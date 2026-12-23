-- server/texlive/word-import.lua
-- The Word import's Pandoc filter (server.js, convert a .docx to LaTeX):
-- Pandoc reads the document, and this filter gives the LaTeX what a
-- LaTeX author would have written, in the folder Pandoc runs in:
--
-- - the pictures, in images/, EMF and WMF ones (Word's drawings) made PDF
--   with Inkscape, at their width in the page's text;
-- - the captions Word writes below or above a picture or a table
--   ("Figure 1 : …", the Caption style) as LaTeX figures and table
--   captions, which LaTeX numbers; the table of contents as
--   \tableofcontents; section numbers as LaTeX's, when Word numbered them;
-- - Zotero's and Mendeley's citations as biblatex's, their references in
--   references.bib, in the biblatex style closest to the document's;
-- - Word's comments, their replies and whether they are done, and its
--   tracked changes as Feuillet's comments and suggestions;
-- - the document's language, as Word declares it, unless the editor read
--   another in its text.
--
-- Warnings go to stderr as [WARNING] lines; what could not be converted is
-- also said in a comment at the top of the document.

local path = require('pandoc.path')
local text = require('pandoc.text')
local utils = pandoc.utils
local List = pandoc.List

local INPUT = PANDOC_STATE.input_files[1] or ''
local BIBLIOGRAPHY = 'references.bib'

local function warn(message)
	io.stderr:write('[WARNING] ' .. message .. '\n')
end

-- The document's parts (word/document.xml…), as read from its archive.
local archive = {}
do
	local file = io.open(INPUT, 'rb')
	if file then
		local bytes = file:read('a')
		file:close()
		local ok, read = pcall(function() return pandoc.zip.Archive(bytes) end)
		if ok then
			for _, entry in ipairs(read.entries) do archive[entry.path] = entry end
		end
	end
end

local function part(name)
	local entry = archive[name]
	if not entry then return '' end
	local ok, contents = pcall(function() return entry:contents() end)
	return ok and contents or ''
end

local function unescaped(xml)
	return (xml:gsub('&quot;', '"'):gsub('&apos;', "'"):gsub('&lt;', '<')
		:gsub('&gt;', '>'):gsub('&amp;', '&'))
end

local function latexOf(inlines)
	if #inlines == 0 then return '' end
	local written = pandoc.write(pandoc.Pandoc({ pandoc.Plain(inlines) }), 'latex',
		{ wrap_text = 'wrap-none' })
	return (written:gsub('%s+$', ''))
end

local function trimmed(inlines)
	local list = List(inlines):clone()
	local function blank(inline)
		return inline and (inline.t == 'Space' or inline.t == 'SoftBreak')
	end
	while blank(list[1]) do list:remove(1) end
	while blank(list[#list]) do list:remove(#list) end
	return list
end

local function lowered(inlines)
	return (text.lower(utils.stringify(inlines)):gsub('[%s%.:]+$', ''):gsub('^%s+', ''))
end

local function noAttributes(attributes)
	for _ in pairs(attributes) do return false end
	return true
end

-- The language Word declares most: the one most runs have, the document's
-- own (its default) for runs that say none.
local function declaredLanguage()
	local defaults = part('word/styles.xml'):match('<w:docDefaults>(.-)</w:docDefaults>') or ''
	local default = defaults:match('<w:lang%s[^>]-w:val="([%a%-]+)"')
	local document = part('word/document.xml')
	local counts, runs, explicit = {}, 0, 0
	for _ in document:gmatch('<w:r[%s>]') do runs = runs + 1 end
	for value in document:gmatch('<w:lang%s[^>]-w:val="([%a%-]+)"') do
		if not value:match('^x%-') then
			counts[value] = (counts[value] or 0) + 1
			explicit = explicit + 1
		end
	end
	if default and not default:match('^x%-') then
		counts[default] = (counts[default] or 0) + math.max(0, runs - explicit)
	end
	local best, most = nil, 0
	for value, count in pairs(counts) do
		if count > most or (count == most and value < best) then best, most = value, count end
	end
	return best
end

-- What Word's styles say: captions, the table of contents and Zotero's
-- bibliography are kept as marks; other styles go.
local function styleIs(name, words)
	for _, word in ipairs(words) do
		if name == word or name:match(word) then return true end
	end
	return false
end
local CAPTION_STYLES = { 'caption', 'légende', 'beschriftung', 'didascalia', 'epígrafe', 'bijschrift' }
local TOC_STYLES = { '^toc %d', '^contents %d', '^toc heading', '^contents heading' }
local FIGURE_LIST_STYLES = { '^table of figures', '^figure index', '^illustration index' }
local BIBLIOGRAPHY_STYLES = { '^bibliograph' }

local function marked(kind, blocks)
	return pandoc.Div(blocks, pandoc.Attr('', { 'word-' .. kind }))
end
local function isMarked(block, kind)
	return block ~= nil and block.t == 'Div' and block.classes:includes('word-' .. kind)
end

local function markStyles(document)
	document = document:walk({
		Div = function(div)
			local style = text.lower(div.attributes['custom-style'] or '')
			if style == '' then return nil end
			if styleIs(style, CAPTION_STYLES) then return marked('caption', div.content) end
			if styleIs(style, TOC_STYLES) then return marked('toc', div.content) end
			if styleIs(style, FIGURE_LIST_STYLES) then return marked('figures', div.content) end
			if styleIs(style, BIBLIOGRAPHY_STYLES) then return marked('bibliography', div.content) end
			return div.content
		end,
		Span = function(span)
			if span.attributes['custom-style'] then return span.content end
		end,
	})
	return document:walk({
		-- A note's text, without the space its number left.
		Note = function(note)
			local first = note.content[1]
			if first and (first.t == 'Para' or first.t == 'Plain') then
				first.content = trimmed(first.content)
			end
			return note
		end,
	})
end

-- Citations ------------------------------------------------------------

-- The citation style of Zotero's or Mendeley's document preferences.
local function citationStyleId()
	local custom = unescaped(part('docProps/custom.xml'))
	local id = custom:match('<style%s+id="([^"]+)"')
		or custom:match('Mendeley Citation Style_1"[^>]*>%s*<vt:lpwstr>([^<]+)<')
	return id and id:match('([^/]+)$')
end

local function biblatexStyle(id)
	if not id then return nil end
	if id:match('^apa') then return 'apa' end
	if id:match('^modern%-language%-association') then return 'mla' end
	if id:match('^ieee') then return 'ieee' end
	if id:match('^nature') then return 'nature' end
	if id:match('note') then return 'verbose' end
	if id:match('author%-date') or id:match('harvard') or id:match('chicago') then
		return 'authoryear'
	end
	if id:match('vancouver') or id:match('american%-medical') or id:match('numeric')
		or id:match('brackets') then
		return 'numeric-comp'
	end
	return nil
end

local ASCII = {}
do
	local from = 'ÀÁÂÃÄÅàáâãäåÇçÈÉÊËèéêëÌÍÎÏìíîïÑñÒÓÔÕÖØòóôõöøÙÚÛÜùúûüÝýÿŠšŽžŁłĆćČčŚśŹźŻżŘřĚěŮů'
	local to = 'AAAAAAaaaaaaCcEEEEeeeeIIIIiiiiNnOOOOOOooooooUUUUuuuuYyySsZzLlCcCcSsZzZzRrEeUu'
	local index = 1
	for _, code in utf8.codes(from) do
		ASCII[utf8.char(code)] = to:sub(index, index)
		index = index + 1
	end
	ASCII['Œ'], ASCII['œ'], ASCII['Æ'], ASCII['æ'], ASCII['ß'] = 'OE', 'oe', 'AE', 'ae', 'ss'
end
local function asciiOf(value)
	return (value:gsub(utf8.charpattern, function(char) return ASCII[char] or (#char == 1 and char or '') end)
		:gsub('[^%w]', ''))
end

-- Keys as people write them: the first author's family name and the year.
local function keysOf(references)
	local keys, taken = {}, {}
	for _, reference in ipairs(references) do
		local id = utils.stringify(reference.id or '')
		local names = reference.author or reference.editor
		local first = names and names[1]
		local family = first and utils.stringify(first.family or first.literal or '') or ''
		if family == '' then
			family = (utils.stringify(reference.title or ''):match('[%w\128-\255]+') or 'ref')
		end
		local base = asciiOf(family)
		base = (base ~= '' and (base:sub(1, 1):upper() .. base:sub(2)) or 'Ref')
			.. (utils.stringify(reference.issued or ''):match('%d%d%d%d') or '')
		local key = base
		local suffix = string.byte('a')
		while taken[key] do
			suffix = suffix + 1
			key = base .. string.char(suffix)
		end
		taken[key] = true
		keys[id] = key
	end
	return keys
end

local function bracketed(note)
	return note:find(']', 1, true) and ('{' .. note .. '}') or note
end

-- biblatex writes "p." before a page: Zotero's "page 112" is "112".
local PAGE_WORDS = { page = true, pages = true, ['p.'] = true, ['pp.'] = true, p = true, pp = true }
local function postnote(suffix)
	local list = trimmed(suffix)
	while list[1] and list[1].t == 'Str' and list[1].text == ',' do
		list:remove(1)
		list = trimmed(list)
	end
	if #list >= 3 and list[1].t == 'Str' and PAGE_WORDS[text.lower(list[1].text)]
		and list[2].t == 'Space' and list[3].t == 'Str' and list[3].text:match('^%d') then
		list:remove(1)
		list:remove(1)
	end
	return latexOf(list)
end

local function citeCommand(cite, keys)
	local items = cite.citations
	local mode = items[1].mode
	local single = mode == 'AuthorInText' and '\\textcite'
		or mode == 'SuppressAuthor' and '\\autocite*' or '\\autocite'
	local notes, any = {}, false
	for index, item in ipairs(items) do
		local prenote = latexOf(trimmed(item.prefix))
		local post = postnote(item.suffix)
		notes[index] = { prenote, post, keys[item.id] or asciiOf(item.id) }
		if prenote ~= '' or post ~= '' then any = true end
	end
	local function noted(note)
		if note[1] ~= '' then
			return '[' .. bracketed(note[1]) .. '][' .. bracketed(note[2]) .. ']'
		end
		return note[2] ~= '' and ('[' .. bracketed(note[2]) .. ']') or ''
	end
	if #items == 1 then return single .. noted(notes[1]) .. '{' .. notes[1][3] .. '}' end
	if not any then
		local list = {}
		for _, note in ipairs(notes) do list[#list + 1] = note[3] end
		return single:gsub('%*$', '') .. '{' .. table.concat(list, ',') .. '}'
	end
	local out = { mode == 'AuthorInText' and '\\textcites' or '\\autocites' }
	for _, note in ipairs(notes) do out[#out + 1] = noted(note) .. '{' .. note[3] .. '}' end
	return table.concat(out)
end

-- A footnote Zotero made for a citation (note styles): the citation alone.
local function citationOfNote(note)
	if #note.content ~= 1 then return nil end
	local block = note.content[1]
	if block.t ~= 'Para' and block.t ~= 'Plain' then return nil end
	local cite
	for _, inline in ipairs(block.content) do
		if inline.t == 'Cite' and not cite then
			cite = inline
		elseif not (inline.t == 'Space' or (inline.t == 'Str' and inline.text:match('^[%.,;]$'))) then
			return nil
		end
	end
	return cite
end

local BIBLIOGRAPHY_TITLES = {
	['références'] = true, ['références bibliographiques'] = true, ['bibliographie'] = true,
	['references'] = true, ['bibliography'] = true, ['works cited'] = true, ['literatur'] = true,
	['literaturverzeichnis'] = true, ['quellen'] = true, ['referencias'] = true,
	['bibliografía'] = true, ['bibliografia'] = true, ['riferimenti bibliografici'] = true,
	['referências'] = true, ['referências bibliográficas'] = true, ['literatuur'] = true,
	['referenties'] = true, ['sources'] = true, ['ouvrages cités'] = true,
}

local function citations(document, lang)
	local references = document.meta.references
	local cites = 0
	document:walk({ Cite = function() cites = cites + 1 end })
	if cites == 0 or not references or #references == 0 then return document, nil end

	-- The style: the document's preferences, else as its citations read.
	local numeric, inNotes = 0, 0
	document:walk({
		Cite = function(cite)
			local shown = utils.stringify(cite.content)
			if (#cite.content == 1 and cite.content[1].t == 'Superscript')
				or shown:match('^%[[%d%s,%-–]+%]$') or shown:match('^%d[%d%s,%-–]*$') then
				numeric = numeric + 1
			end
		end,
		Note = function(note)
			if citationOfNote(note) then inNotes = inNotes + 1 end
		end,
	})
	local style = biblatexStyle(citationStyleId())
		or (numeric * 2 > cites and 'numeric-comp')
		or (inNotes * 2 > cites and 'verbose')
		or 'authoryear'

	local keys = keysOf(references)
	local function cited(cite) return pandoc.RawInline('latex', citeCommand(cite, keys)) end
	document = document:walk({
		Note = style == 'verbose' and function(note)
			local cite = citationOfNote(note)
			if cite then return cited(cite) end
		end or nil,
	}):walk({ Cite = cited })

	-- references.bib: titles in the document's language keep their case.
	for _, reference in ipairs(references) do
		reference.id = keys[utils.stringify(reference.id or '')]
		if not reference.language and lang then reference.language = lang end
	end
	local bib = pandoc.write(pandoc.Pandoc({}, pandoc.Meta({ references = references })), 'biblatex')
	bib = bib:gsub(',?\n%s*langid = {[^}\n]*}', '')
	local file = io.open(BIBLIOGRAPHY, 'w')
	file:write(bib)
	file:close()
	document.meta.references = nil

	-- The list where Word had it, under its heading, else at the end;
	-- Zotero's list as Word showed it goes, biblatex making it.
	local blocks, placed = List(), false
	for _, block in ipairs(document.blocks) do
		if not isMarked(block, 'bibliography') then blocks:insert(block) end
	end
	for index, block in ipairs(blocks) do
		local following = blocks[index + 1]
		if not placed and block.t == 'Header' and BIBLIOGRAPHY_TITLES[lowered(block.content)]
			and (not following or (following.t == 'Header' and following.level <= block.level)) then
			blocks[index] = pandoc.RawBlock('latex',
				'\\printbibliography[title={' .. latexOf(block.content) .. '}]')
			placed = true
		end
	end
	if not placed then blocks:insert(pandoc.RawBlock('latex', '\\printbibliography')) end
	document.blocks = blocks
	return document, style
end

-- Comments and tracked changes ----------------------------------------

local B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
local function base64(data)
	local out = {}
	for index = 1, #data, 3 do
		local a, b, c = data:byte(index, index + 2)
		local n = (a << 16) | ((b or 0) << 8) | (c or 0)
		local function digit(shift)
			local value = (n >> shift) & 63
			return B64:sub(value + 1, value + 1)
		end
		out[#out + 1] = digit(18) .. digit(12) .. (b and digit(6) or '=') .. (c and digit(0) or '=')
	end
	return table.concat(out)
end

-- Word's dates (2024-05-02T09:00:00Z) as milliseconds since 1970.
local function millisecondsOf(date)
	local y, mo, d, h, mi, s = (date or ''):match('^(%d+)%-(%d+)%-(%d+)T?(%d*):?(%d*):?(%d*)')
	if not y then return os.time() * 1000 end
	y, mo, d = tonumber(y), tonumber(mo), tonumber(d)
	if mo <= 2 then y = y - 1 end
	local era = y // 400
	local yoe = y - era * 400
	local doy = (153 * (mo + (mo > 2 and -3 or 9)) + 2) // 5 + d - 1
	local doe = yoe * 365 + yoe // 4 - yoe // 100 + doy
	local days = era * 146097 + doe - 719468
	return (((days * 24 + (tonumber(h) or 0)) * 60 + (tonumber(mi) or 0)) * 60
		+ (tonumber(s) or 0)) * 1000
end

local function userOf(name)
	local user = (name or ''):gsub('[,`#<>\n\r]', ' '):gsub('%s+', ' '):gsub('^ ', ''):gsub(' $', '')
	return user ~= '' and user or 'Word'
end

local SALT = utils.sha1(INPUT .. os.time() .. os.clock()):sub(1, 6)
local function idOf(kind, id) return 'word-' .. SALT .. '-' .. kind .. tostring(id):gsub('[^%w]', '') end

-- Word's threads: a reply names its comment's last paragraph (paraId).
local function threadsOf()
	local paragraphOf, commentOf = {}, {}
	for attributes, body in part('word/comments.xml'):gmatch('<w:comment%s([^>]*)>(.-)</w:comment>') do
		local id = attributes:match('w:id="(%-?%d+)"')
		local last
		for paragraph in body:gmatch('w14:paraId="(%x+)"') do last = paragraph end
		if id and last then
			paragraphOf[id] = last
			commentOf[last] = id
		end
	end
	local threads = {}
	for attributes in part('word/commentsExtended.xml'):gmatch('<w15:commentEx%s([^>]*)>') do
		local paragraph = attributes:match('w15:paraId="(%x+)"')
		if paragraph then
			threads[paragraph] = {
				parent = commentOf[attributes:match('w15:paraIdParent="(%x+)"') or ''],
				done = attributes:match('w15:done="1"') ~= nil,
			}
		end
	end
	return paragraphOf, threads
end

local function annotations(document)
	local comments, ends, count = {}, {}, 0
	document:walk({
		Span = function(span)
			local id = span.attributes.id
			if span.classes:includes('comment-start') and id then
				comments[id] = {
					author = span.attributes.author,
					date = span.attributes.date,
					text = utils.stringify(span.content),
				}
			elseif span.classes:includes('comment-end') and id then
				ends[id] = true
			end
		end,
	})
	local paragraphOf, threads = threadsOf()
	for id, comment in pairs(comments) do
		local thread = threads[paragraphOf[id] or '']
		if thread then
			comment.done = thread.done
			if thread.parent and thread.parent ~= id and comments[thread.parent] then
				comment.parent = thread.parent
				local parent = comments[thread.parent]
				parent.replies = parent.replies or {}
				table.insert(parent.replies, id)
			end
		end
	end

	local function openComment(id)
		local comment = comments[id]
		local replies = {}
		table.sort(comment.replies or {}, function(a, b)
			return millisecondsOf(comments[a].date) < millisecondsOf(comments[b].date)
		end)
		for _, reply in ipairs(comment.replies or {}) do
			local response = comments[reply]
			replies[#replies + 1] = string.format(
				"<#### response id: '%s', user: %s, time: %d, content64: '%s' ####/>",
				idOf('r', reply), userOf(response.author), millisecondsOf(response.date),
				base64(response.text))
		end
		count = count + 1
		return pandoc.RawInline('latex', string.format(
			"`<### comment id: %s, user: %s, time: %d, content64: '%s', responses: [%s], resolved: %s ###>`",
			idOf('c', id), userOf(comment.author), millisecondsOf(comment.date), base64(comment.text),
			table.concat(replies, ', '), comment.done and 'true' or 'false'))
	end
	local function closeComment(id)
		return pandoc.RawInline('latex', '`</### comment id: ' .. idOf('c', id) .. ' ###>`')
	end
	local changes = 0
	local function review(span, original, inner)
		changes = changes + 1
		local id = idOf('s', changes)
		local out = List({ pandoc.RawInline('latex', string.format(
			"`<### review id: %s, user: %s, time: %d, original: '%s', responses: [], resolved: false ###>`",
			id, userOf(span.attributes.author), millisecondsOf(span.attributes.date), base64(original))) })
		out:extend(inner)
		out:insert(pandoc.RawInline('latex', '`</### review id: ' .. id .. ' ###>`'))
		return out
	end

	document = document:walk({
		Span = function(span)
			local classes, id = span.classes, span.attributes.id
			if classes:includes('comment-start') and id and comments[id] then
				if comments[id].parent then return {} end
				if not ends[id] then return { openComment(id), closeComment(id) } end
				return openComment(id)
			elseif classes:includes('comment-end') then
				local out = List(span.content)
				if id and comments[id] and not comments[id].parent then out:insert(closeComment(id)) end
				return out
			elseif classes:includes('insertion') then
				return review(span, '', span.content)
			elseif classes:includes('deletion') then
				return review(span, latexOf(span.content), {})
			elseif classes:includes('paragraph-insertion') or classes:includes('paragraph-deletion') then
				return span.content
			end
		end,
	})
	return document, count, changes
end

-- Figures, tables, contents ---------------------------------------------

local FIGURE_WORDS = {
	figure = true, fig = true, image = true, illustration = true, graphique = true, photo = true,
	carte = true, ['schéma'] = true, abbildung = true, abb = true, figura = true, afbeelding = true,
	grafik = true, chart = true, graph = true, map = true, planche = true, plate = true, exhibit = true,
}
local TABLE_WORDS = {
	tableau = true, table = true, tab = true, tabelle = true, tabla = true, tabela = true,
	tabel = true, tabella = true,
}
local SEPARATORS = { [''] = true, [':'] = true, ['.'] = true, ['-'] = true, ['–'] = true, ['—'] = true }

-- "Figure 1 : " at the start of a caption: its kind, the inlines after, and
-- whether something parts them (a colon, a full stop, a dash, or nothing
-- follows), unlike in a sentence: "Figure 1 shows…".
local function label(inlines)
	local head, found, kind, parted = '', nil, nil, false
	for index = 1, math.min(#inlines, 8) do
		local inline = inlines[index]
		if inline.t == 'Str' then
			head = head .. inline.text
		elseif inline.t == 'Space' or inline.t == 'SoftBreak' then
			head = head .. ' '
		else
			break
		end
		local plain = head:gsub('\u{a0}', ' ')
		local word, number, rest = plain:match('^(%S+) +(%S-)([:%.]?)%s*$')
		local separator = ''
		if not word then
			word, number, separator = plain:match('^(%S+) +(%S+) +(%S+)%s*$')
			rest = ''
		end
		if word then
			word = text.lower(word):gsub('%.$', '')
			number = number:gsub('[:%.]$', '')
			local isNumber = number:match('%d') or number:match('^[IVXLCivxlc]+$')
			local what = FIGURE_WORDS[word] and 'figure' or TABLE_WORDS[word] and 'table'
			if what and isNumber and SEPARATORS[separator] and (rest == '' or SEPARATORS[rest]) then
				local next = inlines[index + 1]
				if not next or next.t == 'Space' or next.t == 'SoftBreak' then
					found, kind = index, what
					parted = separator ~= '' or rest ~= '' or not next
				end
			end
		end
	end
	if not found then return nil, inlines end
	local rest = List()
	for index = found + 1, #inlines do rest:insert(inlines[index]) end
	return kind, trimmed(rest), parted
end

local function onlyImage(block)
	if not block or (block.t ~= 'Para' and block.t ~= 'Plain') then return nil end
	local image
	for _, inline in ipairs(block.content) do
		if inline.t == 'Image' and not image then
			image = inline
		elseif inline.t ~= 'Space' and inline.t ~= 'SoftBreak' and inline.t ~= 'LineBreak' then
			return nil
		end
	end
	return image
end

-- A caption: Word's Caption style, or a paragraph that starts as one.
local function captionOf(block)
	if not block then return nil end
	local inlines
	if isMarked(block, 'caption') then
		local first = block.content[1]
		if #block.content ~= 1 or (first.t ~= 'Para' and first.t ~= 'Plain') then return nil end
		inlines = first.content
		local kind, rest = label(inlines)
		return kind or 'any', rest
	end
	if block.t ~= 'Para' and block.t ~= 'Plain' then return nil end
	local kind, rest, parted = label(block.content)
	if kind and parted then return kind, rest end
	return nil
end

local function figureOf(image, caption)
	local picture = image:clone()
	picture.caption = {}
	return pandoc.Figure({ pandoc.Plain({ picture }) }, { pandoc.Plain(caption) })
end

local function captioned(tableBlock, caption)
	tableBlock.caption = { long = { pandoc.Plain(caption) } }
	return tableBlock
end

local function arranged(blocks)
	local out = List()
	local index = 1
	while index <= #blocks do
		local block, following = blocks[index], blocks[index + 1]
		local followingKind, followingCaption = captionOf(following)
		local kind, caption = captionOf(block)
		local image = onlyImage(block)
		-- Above a picture or a table, a paragraph that only starts as a caption
		-- gives way to one in Word's Caption style below.
		if kind and not isMarked(block, 'caption') and isMarked(blocks[index + 2], 'caption') then
			local below = captionOf(blocks[index + 2])
			if below == kind or below == 'any' then kind = nil end
		end
		if isMarked(block, 'toc') or (block.t == 'Header' and isMarked(following, 'toc')) then
			index = index + 1
			while isMarked(blocks[index], 'toc') do index = index + 1 end
			out:insert(pandoc.RawBlock('latex', '\\tableofcontents'))
		elseif isMarked(block, 'figures') or (block.t == 'Header' and isMarked(following, 'figures')) then
			-- Word's table of figures, or of tables, as its entries say.
			local first = isMarked(block, 'figures') and block or following
			local word = text.lower(utils.stringify(first.content[1] or {})):match('^([^%s%d%.]+)')
			index = index + 1
			while isMarked(blocks[index], 'figures') do index = index + 1 end
			out:insert(pandoc.RawBlock('latex',
				TABLE_WORDS[word or ''] and '\\listoftables' or '\\listoffigures'))
		elseif image and followingKind and followingKind ~= 'table' then
			out:insert(figureOf(image, followingCaption))
			index = index + 2
		elseif block.t == 'Table' and followingKind and followingKind ~= 'figure' then
			out:insert(captioned(block, followingCaption))
			index = index + 2
		elseif kind and kind ~= 'table' and onlyImage(following) then
			out:insert(figureOf(onlyImage(following), caption))
			index = index + 2
		elseif kind and kind ~= 'figure' and following and following.t == 'Table' then
			out:insert(captioned(following, caption))
			index = index + 2
		else
			out:insert(block)
			index = index + 1
		end
	end
	return out
end

-- Captions Pandoc itself made: without the number LaTeX gives.
local function relabelled(element)
	local long = element.caption and element.caption.long
	local first = long and long[1]
	if first and (first.t == 'Plain' or first.t == 'Para') then
		local kind, rest = label(first.content)
		if kind then first.content = rest end
	end
	return element
end

-- Headings ----------------------------------------------------------------

local function manualNumber(header)
	local first, second = header.content[1], header.content[2]
	return first and first.t == 'Str' and first.text:match('^%d+[%.%d]*[%.%)]?$') ~= nil
		and second and second.t == 'Space'
end

-- Whether Word numbers its headings: a heading style with a list.
local function wordNumbersHeadings()
	local headingIds = {}
	for attributes, body in part('word/styles.xml'):gmatch('<w:style%s([^>]*)>(.-)</w:style>') do
		local name = text.lower(body:match('<w:name w:val="([^"]+)"') or '')
		local id = attributes:match('w:styleId="([^"]+)"')
		if name:match('^heading %d$') and id then
			if body:match('<w:numId w:val="[1-9]') then return true end
			headingIds[id] = true
		end
	end
	for properties in part('word/document.xml'):gmatch('<w:pPr>(.-)</w:pPr>') do
		local style = properties:match('<w:pStyle w:val="([^"]+)"')
		if style and headingIds[style] and properties:match('<w:numId w:val="[1-9]') then
			return true
		end
	end
	return false
end

local function headings(document)
	local targets = {}
	document:walk({
		Link = function(link)
			local target = link.target:match('^#(.+)')
			if target then targets[target] = true end
		end,
	})
	local count, numbered = 0, 0
	document:walk({
		Header = function(header)
			count = count + 1
			if manualNumber(header) then numbered = numbered + 1 end
		end,
	})
	local strip = count > 0 and numbered == count
	if strip or wordNumbersHeadings() then document.meta.numbersections = true end
	return document:walk({
		Header = function(header)
			if strip then
				header.content:remove(1)
				header.content:remove(1)
			end
			if not targets[header.identifier] then header.identifier = '' end
			return header
		end,
		-- Word's bookmarks (_Toc…, _Ref…) that nothing links to.
		Span = function(span)
			local plain = #span.classes == 0
				or (#span.classes == 1 and span.classes[1] == 'anchor')
			if span.identifier ~= '' and not targets[span.identifier] and plain
				and noAttributes(span.attributes) then
				return span.content
			end
		end,
	})
end

-- Pictures ------------------------------------------------------------------

-- The width of the page's text, in inches: Word's last section.
local function textWidth()
	local section = part('word/document.xml'):match('.*<w:sectPr(.-)</w:sectPr>')
	if section then
		local width = tonumber(section:match('<w:pgSz[^>]-w:w="(%d+)"'))
		local left = tonumber(section:match('<w:pgMar[^>]-w:left="(%d+)"'))
		local right = tonumber(section:match('<w:pgMar[^>]-w:right="(%d+)"'))
		if width and left and right and width > left + right then
			return (width - left - right) / 1440
		end
	end
	return 6.3
end

local INCHES = { ['in'] = 1, cm = 1 / 2.54, mm = 1 / 25.4, pt = 1 / 72, px = 1 / 96, [''] = 1 / 96 }
local function inchesOf(value)
	local number, unit = tostring(value or ''):match('^([%d%.]+)(%a*)$')
	number = tonumber(number)
	return number and INCHES[unit] and number * INCHES[unit]
end

local KEPT = { ['.png'] = true, ['.jpg'] = true, ['.jpeg'] = true, ['.pdf'] = true }
local DRAWN = { ['.emf'] = true, ['.wmf'] = true, ['.svg'] = true }

-- What a drawing is, as Inkscape needs to know: its bytes say, whatever
-- its name (LibreOffice names EMF drawings .wmf).
local function drawingKind(bytes, extension)
	if bytes:sub(41, 44) == ' EMF' then return '.emf' end
	if bytes:sub(1, 4) == '\215\205\198\154' or bytes:sub(1, 4) == '\1\0\9\0'
		or bytes:sub(1, 4) == '\2\0\9\0' then
		return '.wmf'
	end
	return extension
end

local function asPdf(bytes, extension)
	local pdf
	pandoc.system.with_temporary_directory('word-picture', function(directory)
		local source = path.join({ directory, 'picture' .. drawingKind(bytes, extension) })
		local file = io.open(source, 'wb')
		file:write(bytes)
		file:close()
		local ok, made = pcall(pandoc.pipe, 'inkscape', {
			'--export-type=pdf', '--export-filename=-', source,
		}, '')
		if ok and type(made) == 'string' and made:sub(1, 5) == '%PDF-' then pdf = made end
	end)
	return pdf
end

local function pictures(document)
	local width = textWidth()
	local written, taken, failed, folder = {}, {}, List(), false
	local function unique(name)
		local stem, extension = path.split_extension(name)
		local candidate, index = name, 2
		while taken[text.lower(candidate)] do
			candidate = stem .. '-' .. index .. extension
			index = index + 1
		end
		taken[text.lower(candidate)] = true
		return candidate
	end
	local function store(source)
		local _, bytes = pandoc.mediabag.lookup(source)
		if not bytes then return nil end
		local stem, extension = path.split_extension(path.filename(source))
		extension = text.lower(extension)
		local name, contents, ok = stem .. extension, bytes, true
		if DRAWN[extension] then
			local pdf = asPdf(bytes, extension)
			if pdf then
				name, contents = stem .. '.pdf', pdf
			else
				ok = false
			end
		elseif not KEPT[extension] then
			ok = false
		end
		if not folder then
			pandoc.system.make_directory('images', true)
			folder = true
		end
		name = unique(path.join({ 'images', name }))
		local file = io.open(name, 'wb')
		file:write(contents)
		file:close()
		if not ok then
			failed:insert(name)
			warn('A picture could not be converted for LaTeX: ' .. name)
		end
		return { name = name, ok = ok }
	end
	document = document:walk({
		Image = function(image)
			if written[image.src] == nil then written[image.src] = store(image.src) or false end
			local stored = written[image.src]
			if not stored then return nil end
			if not stored.ok then
				return pandoc.RawInline('latex', '\\fbox{' .. latexOf({ pandoc.Code(stored.name) }) .. '}')
			end
			image.src = stored.name
			local inches = inchesOf(image.attributes.width)
			if inches then
				image.attributes.width = string.format('%d%%', math.min(100, math.floor(inches / width * 100 + 0.5)))
			end
			image.attributes.height = nil
			return image
		end,
	})
	return document, failed
end

-- What was left out ---------------------------------------------------------

local NOTICES = {
	en = {
		intro = 'Converted from %s. Not converted, see the Word document: %s.',
		charts = '%d chart(s)', smartart = '%d SmartArt graphic(s)', pictures = '%d picture(s) (%s)',
	},
	fr = {
		intro = 'Converti de %s. Non converti, voyez le document Word : %s.',
		charts = '%d graphique(s)', smartart = '%d graphique(s) SmartArt', pictures = '%d image(s) (%s)',
	},
}

local function notice(document, failed, lang)
	local words = NOTICES[(lang or ''):match('^(%a+)') or 'en'] or NOTICES.en
	local document_xml = part('word/document.xml')
	local missing = {}
	local charts = select(2, document_xml:gsub('<c:chart%s', ''))
	local smartart = select(2, document_xml:gsub('<dgm:relIds%s', ''))
	if charts > 0 then missing[#missing + 1] = string.format(words.charts, charts) end
	if smartart > 0 then missing[#missing + 1] = string.format(words.smartart, smartart) end
	if #failed > 0 then
		missing[#missing + 1] = string.format(words.pictures, #failed, table.concat(failed, ', '))
	end
	if #missing == 0 then return document end
	if charts > 0 then warn(charts .. ' chart(s) could not be converted') end
	if smartart > 0 then warn(smartart .. ' SmartArt graphic(s) could not be converted') end
	local line = string.format(words.intro, path.filename(INPUT), table.concat(missing, ', '))
	document.blocks:insert(1, pandoc.RawBlock('latex', '% ' .. line))
	return document
end

function Pandoc(document)
	-- The language the editor read in the text, as Word declares it when
	-- they agree (en-GB, pt-BR); else Word's.
	local lang = document.meta.lang and utils.stringify(document.meta.lang) or ''
	local declared = declaredLanguage()
	if declared and (lang == '' or lang:match('^(%a+)') == declared:match('^(%a+)')) then
		lang = declared
	end
	if lang == '' then lang = nil end
	-- Pandoc's babel name for Canadian French (canadien) has no babel
	-- file: French's.
	if lang and lang:match('^fr%-CA') then lang = 'fr' end
	if lang then document.meta.lang = lang end
	document = markStyles(document)
	local style
	document, style = citations(document, lang)
	if style then
		local block = pandoc.MetaBlocks({ pandoc.RawBlock('latex', table.concat({
			'\\usepackage{csquotes}',
			'\\usepackage[style=' .. style .. ']{biblatex}',
			'\\addbibresource{' .. BIBLIOGRAPHY .. '}',
		}, '\n')) })
		local includes = document.meta['header-includes']
		document.meta['header-includes'] = includes and pandoc.MetaList({ includes, block })
			or pandoc.MetaList({ block })
	end
	document = annotations(document)
	document = document:walk({ Blocks = arranged })
	document = document:walk({ Figure = relabelled, Table = relabelled })
	document = headings(document)
	local failed
	document, failed = pictures(document)
	document = document:walk({
		Div = function(div)
			for _, kind in ipairs({ 'caption', 'toc', 'figures', 'bibliography' }) do
				if div.classes:includes('word-' .. kind) then return div.content end
			end
		end,
	})
	return notice(document, failed, lang)
end
