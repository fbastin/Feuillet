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
--   with biblatex, or a CSL style the project holds, citeproc writes them;
-- - figures in PDF, EPS or SVG as PNG pictures (Ghostscript, Inkscape), as
--   Word shows none of these, found as graphicx finds them: without their
--   extension, or in a \graphicspath folder.
--
-- A figure Pandoc could not read (a TikZ drawing) says so in its place.
-- Warnings go to stderr as [WARNING] lines, which the editor counts. The
-- filter runs as the compiles do, under the connection's uid.

local path = require('pandoc.path')
local text = require('pandoc.text')
local utils = pandoc.utils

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
		caption = ':',
		drawing = 'This figure could not be converted (a drawing, such as TikZ): see it in the PDF.',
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
		caption = '–',
		drawing = 'Cette figure n’a pas pu être convertie (un dessin, par exemple TikZ) : voyez-la dans le PDF.',
	},
	de = {
		figure = 'Abbildung', table = 'Tabelle', equation = 'Gleichung',
		section = 'Abschnitt', subsection = 'Abschnitt',
		subsubsection = 'Abschnitt', chapter = 'Kapitel', appendix = 'Anhang',
		theorem = 'Satz', lemma = 'Lemma', definition = 'Definition',
		caption = ':',
		drawing = 'Diese Abbildung konnte nicht umgewandelt werden (eine Zeichnung, etwa TikZ): siehe PDF.',
	},
	es = {
		figure = 'Figura', table = 'Cuadro', equation = 'Ecuación',
		section = 'sección', subsection = 'sección', subsubsection = 'sección',
		chapter = 'capítulo', appendix = 'Apéndice', theorem = 'Teorema',
		lemma = 'Lema', definition = 'Definición',
		caption = ':',
		drawing = 'Esta figura no se pudo convertir (un dibujo, como TikZ): véala en el PDF.',
	},
	it = {
		figure = 'Figura', table = 'Tabella', equation = 'Equazione',
		section = 'sezione', subsection = 'sezione', subsubsection = 'sezione',
		chapter = 'capitolo', appendix = 'Appendice', theorem = 'Teorema',
		lemma = 'Lemma', definition = 'Definizione',
		caption = ':',
		drawing = 'Questa figura non è stata convertita (un disegno, come TikZ): vedila nel PDF.',
	},
	pt = {
		figure = 'Figura', table = 'Tabela', equation = 'Equação',
		section = 'seção', subsection = 'seção', subsubsection = 'seção',
		chapter = 'capítulo', appendix = 'Apêndice', theorem = 'Teorema',
		lemma = 'Lema', definition = 'Definição',
		caption = ':',
		drawing = 'Esta figura não pôde ser convertida (um desenho, como TikZ): veja-a no PDF.',
	},
}
local names = NAMES.en

local function capitalized(word)
	return text.upper(text.sub(word, 1, 1)) .. text.sub(word, 2)
end

-- Meta: the document's language, and what citeproc would need.
local ownBibliography = false
local referencesTitle = 'References'
local bbl = read(job .. '.bbl') or ''

local function readMeta(meta)
	local lang = utils.stringify(meta.lang or ''):match('^(%a+)') or 'en'
	names = setmetatable(NAMES[lang] or {}, { __index = NAMES.en })
	if meta['reference-section-title'] then
		referencesTitle = utils.stringify(meta['reference-section-title'])
	end
	-- As the document's style wrote it, unless a CSL style was chosen;
	-- biblatex's .bbl holds data, not the list.
	ownBibliography = meta.csl == nil
		and bbl:find('\\begin{thebibliography}', 1, true) ~= nil
		and bbl:find('\\bibitem', 1, true) ~= nil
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
local graphicspath = main:match('\\graphicspath%s*(%b{})')
if graphicspath then
	for _, folder in ipairs(groups(graphicspath:sub(2, -2))) do
		folders[#folders + 1] = folder
	end
end
local EXTENSIONS = { '.pdf', '.png', '.jpg', '.jpeg', '.eps', '.svg' }
local PNG = '\137PNG\r\n\26\n'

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
		ok, bytes = pcall(pandoc.pipe, 'gs', {
			'-q', '-dSAFER', '-dBATCH', '-dNOPAUSE', '-sDEVICE=pngalpha', '-r200',
			'-dFirstPage=1', '-dLastPage=1',
			extension == '.pdf' and '-dUseCropBox' or '-dEPSCrop',
			'-sOutputFile=-', file,
		}, '')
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
	local options = main:match('\\usepackage%s*%[([^%]]*)%]%s*{natbib}') or ''
	local style = main:match('\\setcitestyle%s*(%b{})') or ''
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

local citations = {
	Cite = function(cite)
		if not ownBibliography then return nil end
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
		local list = bibliography()
		if list then document.blocks:extend(list) end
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

return {
	{ Meta = readMeta },
	captions,
	references,
	citations,
	{ Pandoc = finish },
}
