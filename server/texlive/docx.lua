-- server/texlive/docx.lua
-- The Word export's Pandoc filter (server.js, convert to docx), as ColTex's
-- export: Pandoc reads the project's LaTeX, and this filter gives the
-- document what Pandoc leaves out, from the files the last compile wrote
-- beside the main file:
--
-- - the numbers LaTeX gave, from the .aux: references (\ref, \eqref,
--   \autoref, \cref and \Cref through docx-macros.tex), figure and table
--   captions, labelled equations;
-- - the bibliography as the document's style wrote it (BibTeX's .bbl), each
--   citation labelled as in the PDF, natbib's author-year ones included;
--   with biblatex's numeric and alphabetic styles, its labels and its
--   standard style's entries (docx-biblatex.lua); with its other styles,
--   or a CSL style the project holds, citeproc writes them;
-- - quotation marks as csquotes gives the document's language;
-- - the title page of journal classes (Elsevier, IEEE, ACM, Springer
--   Nature, LNCS, REVTeX, OUP, BMC, amsart, authblk): authors with their
--   affiliations, emails, corresponding author and notes, the abstract and
--   the keywords (docx-title.lua);
-- - figures in PDF, EPS or SVG as PNG pictures (Ghostscript, Inkscape), as
--   Word shows none of these, found as graphicx finds them: without their
--   extension, or in a \graphicspath folder;
-- - drawings (TikZ), which Pandoc leaves out, drawn again by LaTeX with the
--   document's preamble, side by side as the PDF has them.
--
-- A figure still without a picture says so in its place, as a drawing
-- LaTeX could not draw again.
-- Warnings go to stderr as [WARNING] lines, which the editor counts. The
-- filter runs as the compiles do, under the connection's uid.

local path = require('pandoc.path')
local text = require('pandoc.text')
local utils = pandoc.utils

-- The folder of this filter and of the files that come with it.
local HERE = path.directory(PANDOC_SCRIPT_FILE or '')
local Biblatex = dofile(path.join({ HERE, 'docx-biblatex.lua' }))
local Title = dofile(path.join({ HERE, 'docx-title.lua' }))

-- The main file: the last input, after docx-macros.tex.
local input = PANDOC_STATE.input_files[#PANDOC_STATE.input_files] or ''
local job = path.split_extension(path.filename(input))

local function read(file)
	local handle = io.open(file, 'rb')
	if not handle then return nil end
	local content = handle:read('a')
	handle:close()
	return content
end

local function isFile(file)
	local handle = io.open(file, 'rb')
	if not handle then return false end
	-- A folder opens, but does not read.
	local ok = handle:read(0) ~= nil or handle:seek('end') == 0
	handle:close()
	return ok
end

local function warn(message)
	io.stderr:write('[WARNING] ', message, '\n')
end

local function groups(value)
	local found = {}
	for group in value:gmatch('%b{}') do
		found[#found + 1] = group:sub(2, -2)
	end
	return found
end

-- A number as LaTeX wrote it in the .aux: 1, 2.3, A.1, 1a.
local function number(tex)
	local cleaned = tex:gsub('\\[A-Za-z@]+%s*', ''):gsub('[{}]', '')
	return (cleaned:gsub('^%s+', ''):gsub('%s+$', ''))
end

-- What LaTeX wrote of labels and citations, by key.
local labels = {}
local cites = {}

local function readAux(file, depth)
	local aux = depth <= 4 and read(file)
	if not aux then return end
	for key, value in aux:gmatch('\\newlabel(%b{})(%b{})') do
		key = key:sub(2, -2)
		value = value:sub(2, -2)
		local name = key:match('^(.*)@cref$')
		if name then
			-- cleveref's: {[section][1][]1}{…}
			local entry = labels[name] or {}
			entry.kind = value:match('^{%[([%a*]+)%]') or entry.kind
			labels[name] = entry
		else
			local fields = groups(value)
			local entry = labels[key] or {}
			entry.number = number(fields[1] or '')
			-- hyperref's anchor: figure.1, section.2, equation.1.3
			entry.kind = entry.kind or (fields[4] or ''):match('^(%a+)')
			labels[key] = entry
		end
	end
	for key, value in aux:gmatch('\\bibcite(%b{})(%b{})') do
		key = key:sub(2, -2)
		value = value:sub(2, -2)
		local fields = groups(value)
		if #fields >= 3 then
			-- natbib's: {number}{year}{{short authors}}{{long authors}}
			cites[key] = {
				label = number(fields[1]),
				year = fields[2],
				authors = fields[3]:gsub('^{(.*)}$', '%1'),
				natbib = true,
			}
		else
			cites[key] = { label = number(value) }
		end
	end
	-- \include's files, whose paths are the main file's.
	for name in aux:gmatch('\\@input(%b{})') do
		readAux(name:sub(2, -2), depth + 1)
	end
end

readAux(job .. '.aux', 0)
local compiled = next(labels) ~= nil or next(cites) ~= nil
local main = read(input) or ''

-- A line's code, before its comment (a % that no backslash escapes).
local function codeOf(line)
	local at = 1
	while true do
		local found = line:find('%', at, true)
		if not found then return line end
		local before = found - 1
		while before >= 1 and line:sub(before, before) == '\\' do
			before = before - 1
		end
		if (found - 1 - before) % 2 == 0 then return line:sub(1, found - 1) end
		at = found + 1
	end
end

local function uncommented(tex)
	local lines = {}
	for line in (tex .. '\n'):gmatch('([^\n]*)\n') do
		lines[#lines + 1] = codeOf(line)
	end
	return table.concat(lines, '\n')
end

-- The main file's preamble as written, comments included: what comes
-- before \begin{document}; nil without one.
local function preambleOf(tex)
	local start = 1
	for line in (tex .. '\n'):gmatch('([^\n]*)\n') do
		local at = codeOf(line):find('\\begin%s*{document}')
		if at then return tex:sub(1, start + at - 2) end
		start = start + #line + 1
	end
	return nil
end

-- The preamble's code, with the files it reads (\input, the project's own
-- packages): where \graphicspath and natbib's options often are.
local preamble = (function()
	local parts, seen = {}, {}
	local function visit(code, depth)
		parts[#parts + 1] = code
		if depth >= 4 then return end
		local function open(name, extensions)
			for _, extension in ipairs(extensions) do
				local file = name .. extension
				if not seen[file] and isFile(file) then
					seen[file] = true
					visit(uncommented(read(file) or ''), depth + 1)
					return
				end
			end
		end
		for braced in code:gmatch('\\input%s*(%b{})') do
			open(braced:sub(2, -2), { '', '.tex' })
		end
		for name in code:gmatch('\\input%s+([^%s{}\\]+)') do
			open(name, { '', '.tex' })
		end
		for command, list in code:gmatch('\\(%a+)%s*%b[]%s*(%b{})') do
			if command == 'usepackage' or command == 'RequirePackage' then
				for name in list:sub(2, -2):gmatch('[^,%s]+') do open(name, { '.sty' }) end
			end
		end
		for command, list in code:gmatch('\\(%a+)%s*(%b{})') do
			if command == 'usepackage' or command == 'RequirePackage' then
				for name in list:sub(2, -2):gmatch('[^,%s]+') do open(name, { '.sty' }) end
			end
		end
	end
	visit(uncommented(preambleOf(main) or main), 0)
	return table.concat(parts, '\n')
end)()

-- Names as hyperref writes them, by language.
local NAMES = {
	en = {
		figure = 'Figure', table = 'Table', equation = 'Equation',
		section = 'section', subsection = 'section', subsubsection = 'section',
		paragraph = 'paragraph', chapter = 'chapter', appendix = 'Appendix',
		part = 'Part', theorem = 'Theorem', lemma = 'Lemma',
		proposition = 'Proposition', corollary = 'Corollary',
		definition = 'Definition', remark = 'Remark', example = 'Example',
		footnote = 'footnote', item = 'item', algorithm = 'Algorithm',
		listing = 'Listing',
		keywords = 'Keywords', email = 'Email', emails = 'Emails',
		corresponding = 'Corresponding author', colon = ':',
		caption = ':',
		drawing = 'This figure could not be converted (a drawing, such as TikZ): see it in the PDF.',
		sketch = 'This drawing could not be converted: see it in the PDF.',
	},
	fr = {
		figure = 'figure', table = 'tableau', equation = 'équation',
		section = 'section', subsection = 'section', subsubsection = 'section',
		paragraph = 'paragraphe', chapter = 'chapitre', appendix = 'annexe',
		part = 'partie', theorem = 'théorème', lemma = 'lemme',
		proposition = 'proposition', corollary = 'corollaire',
		definition = 'définition', remark = 'remarque', example = 'exemple',
		footnote = 'note', item = 'élément', algorithm = 'algorithme',
		listing = 'listing',
		keywords = 'Mots-clés', email = 'Courriel', emails = 'Courriels',
		corresponding = 'Auteur correspondant', colon = '\u{a0}:',
		caption = '–',
		drawing = 'Cette figure n’a pas pu être convertie (un dessin, par exemple TikZ) : voyez-la dans le PDF.',
		sketch = 'Ce dessin n’a pas pu être converti : voyez-le dans le PDF.',
	},
	de = {
		figure = 'Abbildung', table = 'Tabelle', equation = 'Gleichung',
		section = 'Abschnitt', subsection = 'Abschnitt',
		subsubsection = 'Abschnitt', chapter = 'Kapitel', appendix = 'Anhang',
		theorem = 'Satz', lemma = 'Lemma', definition = 'Definition',
		keywords = 'Schlüsselwörter', email = 'E-Mail', emails = 'E-Mail',
		corresponding = 'Korrespondenzautor',
		caption = ':',
		drawing = 'Diese Abbildung konnte nicht umgewandelt werden (eine Zeichnung, etwa TikZ): siehe PDF.',
		sketch = 'Diese Zeichnung konnte nicht umgewandelt werden: siehe PDF.',
	},
	es = {
		figure = 'Figura', table = 'Cuadro', equation = 'Ecuación',
		section = 'sección', subsection = 'sección', subsubsection = 'sección',
		chapter = 'capítulo', appendix = 'Apéndice', theorem = 'Teorema',
		lemma = 'Lema', definition = 'Definición',
		keywords = 'Palabras clave', email = 'Correo electrónico',
		emails = 'Correos electrónicos', corresponding = 'Autor de correspondencia',
		caption = ':',
		drawing = 'Esta figura no se pudo convertir (un dibujo, como TikZ): véala en el PDF.',
		sketch = 'Este dibujo no se pudo convertir: véalo en el PDF.',
	},
	it = {
		figure = 'Figura', table = 'Tabella', equation = 'Equazione',
		section = 'sezione', subsection = 'sezione', subsubsection = 'sezione',
		chapter = 'capitolo', appendix = 'Appendice', theorem = 'Teorema',
		lemma = 'Lemma', definition = 'Definizione',
		keywords = 'Parole chiave', email = 'Email', emails = 'Email',
		corresponding = 'Autore corrispondente',
		caption = ':',
		drawing = 'Questa figura non è stata convertita (un disegno, come TikZ): vedila nel PDF.',
		sketch = 'Questo disegno non è stato convertito: vedilo nel PDF.',
	},
	pt = {
		figure = 'Figura', table = 'Tabela', equation = 'Equação',
		section = 'seção', subsection = 'seção', subsubsection = 'seção',
		chapter = 'capítulo', appendix = 'Apêndice', theorem = 'Teorema',
		lemma = 'Lema', definition = 'Definição',
		keywords = 'Palavras-chave', email = 'E-mail', emails = 'E-mails',
		corresponding = 'Autor correspondente',
		caption = ':',
		drawing = 'Esta figura não pôde ser convertida (um desenho, como TikZ): veja-a no PDF.',
		sketch = 'Este desenho não pôde ser convertido: veja-o no PDF.',
	},
}
local names = NAMES.en

local function capitalized(word)
	return text.upper(text.sub(word, 1, 1)) .. text.sub(word, 2)
end

-- Meta: the document's language, and what citeproc would need.
local ownBibliography = false
-- biblatex's kind of labels, when the filter writes its citations and its
-- bibliography (docx-biblatex.lua): 'numeric' or 'alphabetic'.
local biblatexFamily = nil
local documentLang = 'en'
local referencesTitle = 'References'
local bbl = read(job .. '.bbl') or ''
-- A list the main file writes itself (thebibliography), read as a .bbl:
-- the filter's list takes the place of the Div Pandoc makes of it.
local listInMain = false
if not bbl:find('\\begin{thebibliography}', 1, true) then
	local list = uncommented(main):match('\\begin{thebibliography}.-\\end{thebibliography}')
	if list then bbl, listInMain = list, true end
end

local function readMeta(meta)
	documentLang = utils.stringify(meta.lang or '')
	if documentLang == '' then documentLang = 'en' end
	local lang = documentLang:match('^(%a+)') or 'en'
	names = setmetatable(NAMES[lang] or {}, { __index = NAMES.en })
	if meta['reference-section-title'] then
		referencesTitle = utils.stringify(meta['reference-section-title'])
	end
	-- As the document's style wrote it, unless a CSL style was chosen:
	-- BibTeX's .bbl holds the list; biblatex's holds data, which the
	-- filter lays out as its numeric and alphabetic styles do, the other
	-- styles being left to citeproc.
	biblatexFamily = meta.csl == nil and Biblatex.family(preamble, bbl) or nil
	ownBibliography = biblatexFamily ~= nil
		or (meta.csl == nil
			and bbl:find('\\begin{thebibliography}', 1, true) ~= nil
			and bbl:find('\\bibitem', 1, true) ~= nil)
	return meta
end

-- Figures and tables numbered as LaTeX did: by their label, else in order
-- after the last one LaTeX numbered, when that number was a plain one.
local counters = { figure = 0, table = 0 }

local function numberOf(kind, identifier)
	local entry = identifier ~= '' and labels[identifier] or nil
	if entry and entry.number and entry.number ~= '' then
		counters[kind] = tonumber(entry.number) or false
		return entry.number
	end
	if counters[kind] == false then return nil end
	counters[kind] = counters[kind] + 1
	return tostring(counters[kind])
end

local function prefixCaption(caption, kind, identifier)
	local value = numberOf(kind, identifier)
	if not value then return end
	local prefix = {
		pandoc.Str(capitalized(names[kind]) .. '\u{a0}' .. value),
		names.caption == ':' and pandoc.Str(':') or pandoc.Space(),
	}
	if names.caption ~= ':' then prefix[#prefix + 1] = pandoc.Str(names.caption) end
	prefix[#prefix + 1] = pandoc.Space()
	local first = caption.long[1]
	if first and (first.t == 'Plain' or first.t == 'Para') then
		for index = #prefix, 1, -1 do
			first.content:insert(1, prefix[index])
		end
	else
		caption.long:insert(1, pandoc.Plain(prefix))
	end
end

local function hasPicture(blocks)
	local found = false
	pandoc.Div(blocks):walk({
		Image = function()
			found = true
		end,
	})
	return found
end

-- Drawings (TikZ, PGF as matplotlib writes it, circuitikz, forest, LaTeX's
-- picture), which Pandoc leaves out of figures: LaTeX draws them again,
-- each on a page of its own (the preview package), in a document with the
-- main file's preamble, with the compile's engine (FEUILLET_ENGINE, which
-- server.js sets, as FEUILLET_SHELL_ESCAPE when compiles may run
-- programs); Ghostscript makes PNG pictures of the pages. Pandoc reads the
-- project again keeping what it does not convert (raw_tex), only to find
-- where they were: Word's text is the first reading's, in which commands
-- Pandoc does not know keep their text. That reading keeps \input as it
-- is: the filter puts the files in their places itself.
local DRAWINGS = {
	'\\begin{tikzpicture}', '\\begin{pgfpicture}', '\\begin{circuitikz}',
	'\\begin{tikzcd}', '\\begin{forest}', '\\begin{picture}',
	'\\includestandalone',
}
local PNG = '\137PNG\r\n\26\n'

-- Ghostscript, by the name it has: on Windows, its own installer's, or the
-- ones TeX Live (rungs) and MiKTeX (mgs) bring.
local GHOSTSCRIPTS = { 'gs', 'gswin64c', 'gswin32c', 'rungs', 'mgs' }
local found

-- Runs it: whether it did what it was asked, and what it wrote.
local function ghostscript(args)
	if found == nil then
		found = false
		for _, name in ipairs(GHOSTSCRIPTS) do
			if pcall(pandoc.pipe, name, { '--version' }, '') then
				found = name
				break
			end
		end
	end
	if not found then return false end
	return pcall(pandoc.pipe, found, args, '')
end
local ENGINES = { pdflatex = 'pdflatex', latex = 'pdflatex', xelatex = 'xelatex', lualatex = 'lualatex' }
local MACROS = path.join({ HERE, 'docx-macros.tex' })

local function drawingCode(block)
	if block.t ~= 'RawBlock' or (block.format ~= 'latex' and block.format ~= 'tex') then
		return nil
	end
	for _, opening in ipairs(DRAWINGS) do
		if block.text:find(opening, 1, true) then return block.text end
	end
	return nil
end

-- A figure's blocks, out of their Divs (minipages, centering), as Word
-- shows them one after the other.
local function flat(blocks, out)
	out = out or pandoc.List()
	for _, block in ipairs(blocks) do
		if block.t == 'Div' then flat(block.content, out) else out:insert(block) end
	end
	return out
end

-- Whether Word shows something of a block.
local function shown(block)
	if block.t == 'RawBlock' then return false end
	if utils.stringify(block):find('%S') then return true end
	local found = false
	pandoc.Div({ block }):walk({
		Image = function() found = true end,
		Math = function() found = true end,
	})
	return found
end

local function figuresOf(document)
	local found = pandoc.List()
	document:walk({ Figure = function(figure) found:insert(figure) end })
	return found
end

-- A file with the ones it reads (\input, \include) in their places, as
-- Pandoc reads them, which keeps them as they are with raw_tex.
local function expanded(tex, depth)
	if depth > 8 then return tex end
	local function file(name)
		for _, candidate in ipairs({ name, name .. '.tex' }) do
			if isFile(candidate) then return expanded(read(candidate) or '', depth + 1) end
		end
		return nil
	end
	local lines = {}
	for line in (tex .. '\n'):gmatch('([^\n]*)\n') do
		local code = codeOf(line)
		local comment = line:sub(#code + 1)
		code = code
			:gsub('\\input%s*(%b{})', function(name) return file(name:sub(2, -2)) end)
			:gsub('\\include%s*(%b{})', function(name) return file(name:sub(2, -2)) end)
			:gsub('\\input%s+([%w%./_-]+)', file)
		lines[#lines + 1] = code .. comment
	end
	return table.concat(lines, '\n')
end

-- The project read again, raw LaTeX kept; nil if Pandoc cannot.
local function rawReading()
	local source = (read(MACROS) or '') .. '\n' .. expanded(main, 0)
	local ok, document = pcall(pandoc.read, source, 'latex+raw_tex')
	return ok and document or nil
end

-- The drawings made into pictures: by their place in `codes`, {name = the
-- name of their PNG in the mediabag} or {error = LaTeX's error}.
local function draw(codes)
	local made = {}
	for index = 1, #codes do made[index] = { error = 'LaTeX did not draw it' } end
	local head = preambleOf(main)
	if not head then return made end
	local engine = ENGINES[os.getenv('FEUILLET_ENGINE') or ''] or 'pdflatex'
	pcall(pandoc.system.with_temporary_directory, 'feuillet-drawings', function(dir)
		local lines = {
			head,
			'\\makeatletter\\@ifpackageloaded{preview}{}{\\usepackage[active,tightpage]{preview}}\\makeatother',
			'\\setlength\\PreviewBorder{1pt}',
			'\\begin{document}',
		}
		for index, code in ipairs(codes) do
			lines[#lines + 1] = '\\typeout{feuillet-drawing-' .. index .. '}'
			lines[#lines + 1] = '\\begin{preview}%\n' .. code .. '%\n\\end{preview}'
		end
		lines[#lines + 1] = '\\typeout{feuillet-drawing-end}'
		lines[#lines + 1] = '\\end{document}'
		local source = path.join({ dir, 'drawings.tex' })
		local handle = io.open(source, 'wb')
		if not handle then return end
		handle:write(table.concat(lines, '\n'), '\n')
		handle:close()
		local args = { '-interaction=nonstopmode', '-output-directory=' .. dir }
		if os.getenv('FEUILLET_SHELL_ESCAPE') == '1' then args[#args + 1] = '-shell-escape' end
		args[#args + 1] = source
		-- The folder TeX may read and write, besides the project's, where
		-- the server lets it read only those (openin_any = p).
		local environment = pandoc.system.environment()
		environment.TEXMFOUTPUT = dir
		-- Errors make LaTeX end in failure: the log says which drawing.
		pcall(pandoc.system.with_environment, environment, function()
			pcall(pandoc.pipe, engine, args, '')
		end)
		local log = read(path.join({ dir, 'drawings.log' })) or ''
		local pdf = path.join({ dir, 'drawings.pdf' })
		if not isFile(pdf) then return end
		local pages = path.join({ dir, 'page-%d.png' })
		if not ghostscript({
			'-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pngalpha', '-r200',
			'-sOutputFile=' .. pages, pdf,
		}) then
			return
		end
		-- One page each, or the pages cannot be told apart.
		local function page(number) return (pages:gsub('%%d', tostring(number))) end
		if not isFile(page(#codes)) or isFile(page(#codes + 1)) then return end
		for index = 1, #codes do
			local from = log:find('feuillet-drawing-' .. index .. '\n', 1, true)
			local to = log:find('feuillet-drawing-'
				.. (index < #codes and tostring(index + 1) or 'end') .. '\n', 1, true)
			local failure = from and to and log:sub(from, to):match('\n(! [^\n]*)')
			local bytes = read(page(index))
			if failure then
				made[index] = { error = failure }
			elseif from and to and bytes and bytes:sub(1, 8) == PNG then
				local name = 'drawing-' .. index .. '.png'
				pandoc.mediabag.insert(name, 'image/png', bytes)
				-- Its width at 200 dpi, in centimetres.
				made[index] = { name = name, width = string.unpack('>I4', bytes, 17) / 200 * 2.54 }
			end
		end
	end)
	return made
end

-- A figure's blocks, its drawings (Divs of the class drawing) in their
-- places among them: the first reading's blocks, aligned with the
-- second's. When they do not align, the drawings, then the text.
local function withDrawings(own, raw, pictureOf)
	local text = flat(own):filter(shown)
	local merged, pictures = pandoc.List(), pandoc.List()
	local next, aligned = 1, true
	for _, block in ipairs(flat(raw)) do
		if drawingCode(block) then
			local picture = pictureOf()
			merged:insert(picture)
			pictures:insert(picture)
		elseif shown(block) then
			if text[next] then
				merged:insert(text[next])
				next = next + 1
			else
				aligned = false
			end
		end
	end
	if aligned and next > #text then return merged, pandoc.List() end
	return pictures, text
end

-- The width Word's page leaves text, in centimetres, about: A4's and
-- Letter's with their usual margins.
local TEXT_WIDTH = 15

-- A figure's drawings laid out as minipages and subfigures lay them out:
-- each with the text after it (its subcaption) in the cell of a table,
-- side by side as many as fit, in rows of the same length. Word makes a
-- column of each block of a figure: the figure becomes one block.
local function arranged(blocks)
	local before, cells = pandoc.List(), pandoc.List()
	for _, block in ipairs(blocks) do
		if block.t == 'Div' and block.classes:includes('drawing') then
			cells:insert({
				blocks = pandoc.List(block.content),
				-- A drawing that failed is a line of text.
				width = tonumber(block.attributes.width) or 0,
			})
		elseif #cells > 0 then
			cells[#cells].blocks:insert(block)
		else
			before:insert(block)
		end
	end
	local widest = 0
	for _, cell in ipairs(cells) do widest = math.max(widest, cell.width) end
	local fit = math.max(1, math.floor(TEXT_WIDTH / math.max(widest, 0.5)))
	local columns = math.ceil(#cells / math.ceil(#cells / fit))
	if columns <= 1 then
		for _, cell in ipairs(cells) do before:extend(cell.blocks) end
		return before
	end
	local rows = pandoc.List()
	for first = 1, #cells, columns do
		local row = pandoc.List()
		for at = first, first + columns - 1 do
			row:insert(pandoc.Cell(cells[at] and cells[at].blocks or {}, pandoc.AlignCenter))
		end
		rows:insert(pandoc.Row(row))
	end
	local specs = pandoc.List()
	for _ = 1, columns do specs:insert({ pandoc.AlignCenter, 1 / columns }) end
	before:insert(pandoc.Table(
		{ long = {} },
		specs,
		pandoc.TableHead(),
		{ { attr = pandoc.Attr(), row_head_columns = 0, head = {}, body = rows } },
		pandoc.TableFoot()
	))
	return before
end

-- Before captions are numbered: the figures Pandoc made without a picture,
-- with their drawings.
local function drawings(document)
	local figures = figuresOf(document)
	local bare = false
	for _, figure in ipairs(figures) do
		if not hasPicture(figure.content) then bare = true end
	end
	if not bare then return nil end
	local reading = rawReading()
	if not reading then return nil end
	-- The same figure in both readings: by its label, else by its place.
	local raws = figuresOf(reading)
	local labelled = {}
	for _, figure in ipairs(raws) do
		if figure.identifier ~= '' then
			labelled[figure.identifier] = labelled[figure.identifier] == nil and figure or false
		end
	end
	local plans, codes = {}, pandoc.List()
	for index, figure in ipairs(figures) do
		if not hasPicture(figure.content) then
			local raw = (figure.identifier ~= '' and labelled[figure.identifier]) or nil
			if not raw and #raws == #figures then raw = raws[index] end
			if raw then
				local first = #codes + 1
				for _, block in ipairs(flat(raw.content)) do
					local code = drawingCode(block)
					if code then codes:insert(code) end
				end
				if #codes >= first then
					plans[index] = { raw = raw.content, first = first, last = #codes }
				end
			end
		end
	end
	if #codes == 0 then return nil end
	local made = draw(codes)
	local index = 0
	return document:walk({
		Figure = function(figure)
			index = index + 1
			local plan = plans[index]
			if not plan then return nil end
			local any = false
			for at = plan.first, plan.last do
				if made[at].name then any = true end
			end
			local caption = utils.stringify(figure.caption.long)
			-- None drawn: the figure says so (captions).
			if not any then
				warn('The drawings of a figure could not be converted: ' .. caption
					.. ' (' .. made[plan.first].error .. ')')
				return nil
			end
			local at = plan.first - 1
			local blocks, text = withDrawings(figure.content, plan.raw, function()
				at = at + 1
				local result = made[at]
				if result.name then
					return pandoc.Div(
						{ pandoc.Plain({ pandoc.Image({}, result.name, '', pandoc.Attr('', { 'drawing' })) }) },
						pandoc.Attr('', { 'drawing' }, { width = string.format('%.2f', result.width) })
					)
				end
				warn('A drawing could not be converted: ' .. caption .. ' (' .. result.error .. ')')
				return pandoc.Div(
					{ pandoc.Para({ pandoc.Emph({ pandoc.Str(names.sketch) }) }) },
					pandoc.Attr('', { 'drawing' })
				)
			end)
			blocks = arranged(blocks) .. text
			-- A lone picture: Word's own figure.
			local lone = #blocks == 1 and blocks[1].t == 'Plain' and #blocks[1].content == 1
				and blocks[1].content[1].t == 'Image'
			figure.content = lone and blocks or { pandoc.Div(blocks) }
			return figure
		end,
	})
end

-- Top down, so that a figure is numbered before the ones inside it, which
-- keep their captions (subfigures).
local captions = {
	traverse = 'topdown',
	Figure = function(figure)
		prefixCaption(figure.caption, 'figure', figure.identifier)
		if not hasPicture(figure.content) then
			figure.content = { pandoc.Para({ pandoc.Emph({ pandoc.Str(names.drawing) }) }) }
			warn('A figure could not be converted: ' .. utils.stringify(figure.caption.long))
		end
		return figure, false
	end,
	Div = function(div)
		local first = div.content[1]
		if div.identifier ~= '' and first and first.t == 'Table' then
			prefixCaption(first.caption, 'table', div.identifier)
			return div, false
		end
	end,
	Table = function(table)
		prefixCaption(table.caption, 'table', table.identifier)
		return table, false
	end,
}

-- Pictures Word shows, found as graphicx finds them.
local folders = { '' }
local graphicspath = preamble:match('\\graphicspath%s*(%b{})')
	or main:match('\\graphicspath%s*(%b{})')
if graphicspath then
	for _, folder in ipairs(groups(graphicspath:sub(2, -2))) do
		folders[#folders + 1] = folder
	end
end
local EXTENSIONS = { '.pdf', '.png', '.jpg', '.jpeg', '.eps', '.svg' }

local function find(source)
	local _, extension = path.split_extension(source)
	for _, folder in ipairs(folders) do
		if extension ~= '' and isFile(folder .. source) then
			return folder .. source
		end
		if extension == '' then
			for _, candidate in ipairs(EXTENSIONS) do
				if isFile(folder .. source .. candidate) then
					return folder .. source .. candidate
				end
			end
		end
	end
	return nil
end

local pictures = {}

local function picture(file)
	if pictures[file] ~= nil then return pictures[file] end
	local _, extension = path.split_extension(file)
	extension = extension:lower()
	local ok, bytes
	if extension == '.pdf' or extension == '.eps' or extension == '.ps' then
		ok, bytes = ghostscript({
			'-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pngalpha', '-r200',
			'-dFirstPage=1', '-dLastPage=1',
			extension == '.pdf' and '-dUseCropBox' or '-dEPSCrop',
			'-sOutputFile=-', file,
		})
	elseif extension == '.svg' then
		ok, bytes = pcall(pandoc.pipe, 'inkscape', {
			'--export-type=png', '--export-dpi=200', '--export-filename=-', file,
		}, '')
	else
		pictures[file] = file
		return file
	end
	if ok and type(bytes) == 'string' and bytes:sub(1, 8) == PNG then
		local name = file .. '.png'
		pandoc.mediabag.insert(name, 'image/png', bytes)
		pictures[file] = name
	else
		warn('Could not make a picture of ' .. file)
		pictures[file] = file
	end
	return pictures[file]
end

local function numberIn(key)
	local entry = labels[key]
	return entry and entry.number ~= '' and entry.number or '??'
end

local references = {
	Image = function(image)
		-- A drawing, already a picture.
		if image.classes:includes('drawing') then return nil end
		local file = find(image.src)
		if not file then return nil end
		image.src = picture(file)
		return image
	end,

	Link = function(link)
		local kind = link.attributes['reference-type']
		local reference = link.attributes['reference']
		if not kind or not reference or not compiled then return nil end
		-- \Cref: docx-macros.tex marks it, to start with a capital.
		local capital = reference:sub(1, 5) == 'Cref:'
		if capital then reference = reference:sub(6) end
		local values, first, labelKind = {}, nil, nil
		for key in reference:gmatch('[^,%s]+') do
			first = first or key
			values[#values + 1] = numberIn(key)
			labelKind = labelKind or (labels[key] and labels[key].kind)
		end
		if not first then return nil end
		local value = table.concat(values, ', ')
		if kind == 'eqref' or (kind == 'autoref' and labelKind == 'equation') then
			value = '(' .. value .. ')'
		end
		if kind == 'autoref' and labelKind and names[labelKind] then
			local name = names[labelKind]
			value = (capital and capitalized(name) or name) .. '\u{a0}' .. value
		end
		link.content = { pandoc.Str(value) }
		link.target = '#' .. first
		return link
	end,

	Math = function(math)
		if math.mathtype ~= 'DisplayMath' then return nil end
		local keys = {}
		for key in math.text:gmatch('\\label%s*(%b{})') do
			keys[#keys + 1] = key:sub(2, -2)
		end
		if #keys == 0 then return nil end
		if not compiled then
			math.text = (math.text:gsub('\\label%s*%b{}', ''))
		elseif #keys == 1 then
			math.text = math.text:gsub('\\label%s*%b{}', '')
				.. '\\qquad (' .. numberIn(keys[1]) .. ')'
		else
			-- One per line (align): each where it is.
			math.text = (math.text:gsub('\\label%s*(%b{})', function(key)
				return '\\qquad (' .. numberIn(key:sub(2, -2)) .. ')'
			end))
		end
		return math
	end,
}

-- Citations as the document's style labels them.
local natbibNumbers = false
do
	local options = preamble:match('\\usepackage%s*%[([^%]]*)%]%s*{natbib}')
		or preamble:match('\\RequirePackage%s*%[([^%]]*)%]%s*{natbib}')
		or ''
	local style = preamble:match('\\setcitestyle%s*(%b{})')
		or main:match('\\setcitestyle%s*(%b{})')
		or ''
	natbibNumbers = options:find('numbers') ~= nil
		or options:find('super') ~= nil
		or style:find('numbers') ~= nil
		or style:find('super') ~= nil
end

local function texInlines(tex)
	local ok, document = pcall(pandoc.read, tex, 'latex')
	if not ok then return pandoc.Inlines({ pandoc.Str(tex) }) end
	return utils.blocks_to_inlines(document.blocks)
end

local function authorYear(entry)
	return entry.natbib and not natbibNumbers and (entry.year or '') ~= ''
end

local function cited(cite)
	local command = ''
	local raw = cite.content[1]
	if raw and raw.t == 'RawInline' then
		command = raw.text:match('^\\(%a+)') or ''
	end
	local parts = {}
	local anyAuthorYear = false
	for _, citation in ipairs(cite.citations) do
		local entry = cites[citation.id]
		local prefix = utils.stringify(citation.prefix)
		local suffix = utils.stringify(citation.suffix)
		local part
		if not entry then
			part = { label = citation.id, prefix = prefix, suffix = suffix }
		elseif authorYear(entry) then
			anyAuthorYear = true
			local authors = utils.stringify(texInlines(entry.authors))
			part = {
				authors = authors,
				year = entry.year,
				prefix = prefix,
				suffix = suffix,
			}
		else
			part = {
				label = entry.label,
				authors = entry.authors and utils.stringify(texInlines(entry.authors)),
				year = entry.year,
				prefix = prefix,
				suffix = suffix,
			}
		end
		parts[#parts + 1] = part
	end

	local function around(part, core)
		local value = core
		if part.prefix ~= '' then value = part.prefix .. ' ' .. value end
		if part.suffix ~= '' then value = value .. ', ' .. part.suffix end
		return value
	end

	local pieces = {}
	if command == 'citeauthor' or command == 'Citeauthor' then
		for _, part in ipairs(parts) do
			pieces[#pieces + 1] = part.authors or part.label
		end
		return table.concat(pieces, ', ')
	end
	if command == 'citeyear' or command == 'citeyearpar' then
		for _, part in ipairs(parts) do
			pieces[#pieces + 1] = around(part, part.year or part.label)
		end
		local value = table.concat(pieces, '; ')
		return command == 'citeyearpar' and '(' .. value .. ')' or value
	end
	local textual = command == 'citet' or command == 'Citet'
		or command == 'citealt' or command == 'Citealt'
		-- natbib's \cite is \citet in author-year mode.
		or (command == 'cite' and anyAuthorYear)
	local bare = command == 'citealt' or command == 'Citealt'
		or command == 'citealp' or command == 'Citealp'
	if anyAuthorYear then
		for _, part in ipairs(parts) do
			if part.year then
				if textual then
					local year = part.year
					if part.suffix ~= '' then year = year .. ', ' .. part.suffix end
					local value = bare and (part.authors .. ' ' .. year)
						or (part.authors .. ' (' .. year .. ')')
					if part.prefix ~= '' then value = part.prefix .. ' ' .. value end
					pieces[#pieces + 1] = value
				else
					pieces[#pieces + 1] = around(part, part.authors .. ', ' .. part.year)
				end
			else
				pieces[#pieces + 1] = around(part, part.label)
			end
		end
		local value = table.concat(pieces, '; ')
		if textual or bare then return value end
		return '(' .. value .. ')'
	end
	-- Numbers or labels, as [1, 2] or Knuth [1].
	if textual then
		for _, part in ipairs(parts) do
			local value = '[' .. around(part, part.label) .. ']'
			if part.authors then value = part.authors .. '\u{a0}' .. value end
			pieces[#pieces + 1] = value
		end
		return table.concat(pieces, ', ')
	end
	for _, part in ipairs(parts) do
		pieces[#pieces + 1] = around(part, part.label)
	end
	local value = table.concat(pieces, ', ')
	return bare and value or '[' .. value .. ']'
end

-- biblatex's citations and bibliography, made when first needed.
local biblatex = nil
local function biblatexOf()
	biblatex = biblatex or Biblatex.new({
		bbl = bbl,
		aux = read(job .. '.aux') or '',
		preamble = preamble,
		lang = documentLang,
		texInlines = texInlines,
	})
	return biblatex
end

local citations = {
	Cite = function(cite)
		if not ownBibliography then return nil end
		if biblatexFamily then return biblatexOf().cite(cite) end
		return pandoc.Str(cited(cite))
	end,
}

-- The list the .bbl holds, where LaTeX prints it: at the end.
local function bibliography()
	local body = bbl:match('\\begin{thebibliography}%s*%b{}(.-)\\end{thebibliography}')
	if not body then return nil end
	local starts = {}
	local position = 1
	while true do
		local first, last = body:find('\\bibitem', position, true)
		if not first then break end
		starts[#starts + 1] = { first, last }
		position = last + 1
	end
	local items = {}
	for index, span in ipairs(starts) do
		local finish = starts[index + 1] and starts[index + 1][1] - 1 or #body
		local item = body:sub(span[2] + 1, finish)
		local rest = item:match('^%s*%b[](.*)$')
		if rest then item = rest end
		local key, content = item:match('^%s*(%b{})(.*)$')
		if key then
			key = key:sub(2, -2)
			content = content
				:gsub('\\natexlab%s*(%b{})', function(group) return group:sub(2, -2) end)
				:gsub('\\newblock', ' ')
			local inlines = texInlines(content)
			local entry = cites[key]
			if not (entry and authorYear(entry)) then
				local label = entry and entry.label or tostring(index)
				inlines:insert(1, pandoc.Space())
				inlines:insert(1, pandoc.Str('[' .. label .. ']'))
			end
			items[#items + 1] = pandoc.Para(inlines)
		end
	end
	if #items == 0 then return nil end
	return {
		pandoc.Header(1, texInlines(referencesTitle), pandoc.Attr('references', { 'unnumbered' })),
		pandoc.Div(items, pandoc.Attr('refs', { 'references' })),
	}
end

local function finish(document)
	if ownBibliography then
		local list = biblatexFamily and biblatexOf().bibliography(referencesTitle)
			or bibliography()
		if not list then return document end
		local placed = false
		if listInMain then
			document.blocks = document.blocks:walk({
				Div = function(div)
					if placed or not div.classes:includes('thebibliography') then return nil end
					placed = true
					return list
				end,
			})
		end
		if not placed then document.blocks:extend(list) end
		return document
	end
	if document.meta.bibliography and utils.citeproc then
		local ok, result = pcall(utils.citeproc, document)
		if ok then return result end
		warn('The bibliography could not be read: ' .. tostring(result))
	end
	-- Citations otherwise lost: their keys.
	return document:walk({
		Cite = function(cite)
			local keys = {}
			for _, citation in ipairs(cite.citations) do
				keys[#keys + 1] = citation.id
			end
			return pandoc.Str('[' .. table.concat(keys, ', ') .. ']')
		end,
	})
end

-- Quotations (\enquote) with the marks csquotes gives the document's
-- language (csquotes.def), outer then inner: Pandoc's Word has English
-- ones. Without csquotes, LaTeX's quotes are English ones too.
local QUOTES = {
	fr = { { '«\u{a0}', '\u{a0}»' }, { '“', '”' } },
	['fr/guillemets'] = { { '«\u{a0}', '\u{a0}»' }, { '«\u{a0}', '\u{a0}»' } },
	['fr/guillemets*'] = { { '«\u{a0}', '\u{a0}»' }, { '«\u{a0}', '\u{a0}»' } },
	['fr/quotes*'] = { { '«\u{a0}', '\u{a0}»' }, { '“\u{a0}', '\u{a0}”' } },
	de = { { '„', '“' }, { '‚', '‘' } },
	['de/guillemets'] = { { '»', '«' }, { '›', '‹' } },
	['de/swiss'] = { { '«', '»' }, { '‹', '›' } },
	it = { { '«', '»' }, { '“', '”' } },
	['it/quotes'] = { { '“', '”' }, { '‘', '’' } },
	es = { { '«', '»' }, { '“', '”' } },
	['es/mexican'] = { { '“', '”' }, { '‘', '’' } },
	pt = { { '«', '»' }, { '“', '”' } },
	['pt/brazilian'] = { { '“', '”' }, { '‘', '’' } },
	['pt-BR'] = { { '“', '”' }, { '‘', '’' } },
	['en/british'] = { { '‘', '’' }, { '“', '”' } },
	['en-GB'] = { { '‘', '’' }, { '“', '”' } },
	nl = { { '„', '”' }, { '‚', '’' } },
}
local CSQUOTES_NAMES = {
	fr = 'french', de = 'german', it = 'italian', es = 'spanish',
	pt = 'portuguese', en = 'english', nl = 'dutch',
}

local function quoteMarks()
	local options = preamble:match('\\usepackage%s*%[([^%]]*)%]%s*{csquotes}')
	if not options and not preamble:find('{csquotes}', 1, true) then return nil end
	local base = documentLang:match('^(%a+)') or 'en'
	local variant = (options or ''):match(
		(CSQUOTES_NAMES[base] or base) .. '%s*=%s*([%w*]+)'
	)
	return variant and QUOTES[base .. '/' .. variant]
		or QUOTES[documentLang] or QUOTES[base]
end

local function requoted(content, depth, marks)
	local inner = pandoc.Inlines(content):walk({
		traverse = 'topdown',
		Quoted = function(quoted) return requoted(quoted.content, depth + 1, marks), false end,
	})
	local pair = marks[(depth - 1) % 2 + 1]
	return pandoc.Inlines({ pandoc.Str(pair[1]) }) .. inner .. pandoc.Inlines({ pandoc.Str(pair[2]) })
end

-- Last: the bibliography's titles too.
local function quotes(document)
	local marks = quoteMarks()
	if not marks then return nil end
	return document:walk({
		traverse = 'topdown',
		Quoted = function(quoted) return requoted(quoted.content, 1, marks), false end,
	})
end

-- The title page of journal classes (docx-title.lua). The authors stay in
-- the Author paragraphs Pandoc writes, with their marks and their notes;
-- the marks are raw Word, which Pandoc leaves out of the file's author
-- property. After them, as Author paragraphs too: the affiliations, the
-- corresponding author, the emails; then the date, the abstract and the
-- keywords, which Pandoc would have written before them, in its styles.
local function superscript(text)
	local escaped = text:gsub('&', '&amp;'):gsub('<', '&lt;'):gsub('>', '&gt;')
	return pandoc.RawInline('openxml',
		'<w:r><w:rPr><w:vertAlign w:val="superscript"/></w:rPr>'
			.. '<w:t xml:space="preserve">' .. escaped .. '</w:t></w:r>')
end

-- Pandoc's own title for the abstract, in the document's language.
local function abstractTitle(meta)
	if meta['abstract-title'] then return utils.stringify(meta['abstract-title']) end
	local ok, html = pcall(pandoc.write, pandoc.Pandoc({}, {
		title = 'title',
		lang = documentLang,
		abstract = pandoc.MetaBlocks({ pandoc.Para({ pandoc.Str('abstract') }) }),
	}), 'html', { template = pandoc.template.compile(pandoc.template.default('html')) })
	local title = ok and html:match('<div class="abstract%-title">([^<]*)</div>')
	return (title and title ~= '') and title or 'Abstract'
end

local function asBlocks(value)
	if value == nil then return nil end
	local kind = utils.type(value)
	if kind == 'Blocks' then return value end
	if kind == 'Inlines' then return pandoc.Blocks({ pandoc.Para(value) }) end
	return pandoc.Blocks({ pandoc.Para(pandoc.Inlines(utils.stringify(value))) })
end

-- Where Pandoc reads these classes' environments: Divs.
local FRONT_DIVS = { 'frontmatter', 'fmbox', 'abstractbox' }
local KEYWORD_DIVS = { 'keyword', 'keywords', 'IEEEkeywords' }

local function anyClass(block, classes)
	for _, class in ipairs(classes) do
		if block.classes:includes(class) then return true end
	end
	return false
end

-- What Pandoc leaves of a title page before the first section: notes
-- (amsart's \thanks) and options (CAS's \author{…}[orcid=…]).
local function leftover(block)
	if block.t ~= 'Para' then return false end
	local notes, other = 0, false
	for _, inline in ipairs(block.content) do
		if inline.t == 'Note' then
			notes = notes + 1
		elseif inline.t ~= 'Space' and inline.t ~= 'SoftBreak' then
			other = true
		end
	end
	if notes > 0 and not other then return true end
	return utils.stringify(block):match('^%[[%w%-]+%s*=.*%]$') ~= nil
end

local function titlePage(document)
	local ok, front = pcall(Title.read, uncommented(expanded(main, 0)))
	if not ok then
		io.stderr:write('[WARNING] The title page could not be read: ', tostring(front), '\n')
		return nil
	end
	if not front then return nil end
	-- Each piece with the preamble's macros, which Pandoc's own reading
	-- expands (\newcommand{\university}{…}).
	local head = uncommented(preambleOf(main) or '')
	local function texBlocks(tex)
		local ok, read = pcall(pandoc.read,
			head .. '\n\\begin{document}\n' .. tex .. '\n\\end{document}\n', 'latex')
		if not ok then return pandoc.Blocks({ pandoc.Para({ pandoc.Str(tex) }) }) end
		return read.blocks
	end
	local function texInlines(tex)
		return utils.blocks_to_inlines(texBlocks(tex))
	end
	local meta = document.meta
	local page = pandoc.Blocks({})
	local function styled(style, inlines)
		return pandoc.Div({ pandoc.Para(inlines) }, { ['custom-style'] = style })
	end
	local function labelled(word)
		return pandoc.Inlines({ pandoc.Emph({ pandoc.Str(word .. names.colon) }), pandoc.Space() })
	end

	if front.authors then
		local authors, affiliations = Title.numbered(front)
		local list, emails, corresponding = {}, {}, false
		for _, author in ipairs(authors) do
			local inlines = texInlines(author.name)
			local name = utils.stringify(inlines)
			local marks = table.concat(author.marks, ',')
			if author.corresponding then
				corresponding = true
				marks = marks .. (marks ~= '' and ',' or '') .. '*'
			end
			if marks ~= '' then inlines:insert(superscript(marks)) end
			for _, note in ipairs(author.notes) do inlines:insert(pandoc.Note(texBlocks(note))) end
			list[#list + 1] = pandoc.MetaInlines(inlines)
			for _, email in ipairs(author.emails) do
				emails[#emails + 1] = { address = utils.stringify(texInlines(email)), name = name }
			end
		end
		meta.author = pandoc.MetaList(list)
		for _, affiliation in ipairs(affiliations) do
			local inlines = pandoc.Inlines({})
			if affiliation.mark then inlines:insert(pandoc.Superscript({ pandoc.Str(affiliation.mark) })) end
			inlines:extend(texInlines(affiliation.text))
			page:insert(styled('Author', inlines))
		end
		if corresponding then
			local inlines = pandoc.Inlines({ pandoc.Superscript({ pandoc.Str('*') }) })
			inlines:extend(front.correspondence and texInlines(front.correspondence)
				or pandoc.Inlines({ pandoc.Str(names.corresponding) }))
			page:insert(styled('Author', inlines))
		end
		if #emails > 0 then
			local inlines = labelled(#emails > 1 and names.emails or names.email)
			for index, email in ipairs(emails) do
				if index > 1 then inlines:extend({ pandoc.Str(','), pandoc.Space() }) end
				inlines:insert(pandoc.Link(email.address, 'mailto:' .. email.address))
				if #authors > 1 then
					inlines:extend({ pandoc.Space(), pandoc.Str('(' .. email.name .. ')') })
				end
			end
			page:insert(styled('Author', inlines))
		end
	end

	if meta.date then
		local date = asBlocks(meta.date)
		page:insert(styled('Date', utils.blocks_to_inlines(date)))
		meta.date = nil
	end
	local abstract = asBlocks(meta.abstract) or (front.abstract and texBlocks(front.abstract))
	if abstract and #abstract > 0 then
		page:insert(styled('Abstract Title', { pandoc.Str(abstractTitle(meta)) }))
		page:insert(pandoc.Div(abstract, { ['custom-style'] = 'Abstract' }))
	end
	meta.abstract = nil
	if #front.keywords > 0 then
		local inlines = labelled(names.keywords)
		for index, keyword in ipairs(front.keywords) do
			if index > 1 then inlines:extend({ pandoc.Str(','), pandoc.Space() }) end
			inlines:extend(texInlines(keyword))
		end
		page:insert(styled('Abstract', inlines))
	end

	local body, started = pandoc.Blocks({}), false
	local function keep(blocks)
		for _, block in ipairs(blocks) do
			if block.t == 'Header' then started = true end
			if block.t == 'Div' and anyClass(block, KEYWORD_DIVS) then
				-- Written with the abstract.
			elseif block.t == 'Div' and anyClass(block, FRONT_DIVS) then
				keep(block.content)
			elseif started or not leftover(block) then
				body:insert(block)
			end
		end
	end
	keep(document.blocks)
	document.blocks = page .. body
	document.meta = meta
	return document
end

return {
	{ Meta = readMeta },
	{ Pandoc = drawings },
	{ Pandoc = titlePage },
	captions,
	references,
	citations,
	{ Pandoc = finish },
	{ Pandoc = quotes },
}
