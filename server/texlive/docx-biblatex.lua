-- server/texlive/docx-biblatex.lua
-- The Word export's biblatex (docx.lua, which loads it): citations and the
-- bibliography as biblatex's numeric and alphabetic styles write them,
-- from what the last compile wrote. The labels are biblatex's: the numbers
-- the .aux holds (defernumbers), else the order of the .bbl's list, which
-- biber sorted as the document asks; alphabetic labels from the .bbl. The
-- entries are the .bbl's, which biber filled (names split, cross-references
-- resolved), laid out as biblatex's standard style (standard.bbx) does,
-- with its words in the document's language (its .lbx files, abbreviated
-- as it does by default). Styles of other kinds (author-year, author-title)
-- are left to citeproc.

local utils = pandoc.utils
local text = require('pandoc.text')

local M = {}

-- biblatex's words, from its .lbx files.
local WORDS = {
	en = {
		['in'] = 'in', byeditor = 'ed. by', edition = 'ed.', page = 'p.', pages = 'pp.',
		['and'] = 'and', andothers = 'et al.', urlseen = 'visited on',
		phdthesis = 'PhD thesis', mathesis = 'MA thesis', techreport = 'tech. rep.',
		volume = 'vol.', editor = 'ed.', editors = 'eds.',
		months = { 'Jan.', 'Feb.', 'Mar.', 'Apr.', 'May', 'June', 'July', 'Aug.', 'Sept.', 'Oct.', 'Nov.', 'Dec.' },
	},
	fr = {
		['in'] = 'in', byeditor = 'sous la dir. de', edition = 'éd.', page = 'p.', pages = 'p.',
		['and'] = 'et', andothers = 'et al.', urlseen = 'visité le',
		phdthesis = 'thèse de doct.', mathesis = 'mém. de mast.', techreport = 'rapp. tech.',
		volume = 't.', editor = 'éd.', editors = 'éd.',
		months = { 'jan.', 'fév.', 'mars', 'avr.', 'mai', 'juin', 'juill.', 'août', 'sept.', 'oct.', 'nov.', 'déc.' },
	},
	de = {
		['in'] = 'in', byeditor = 'hrsg. von', edition = 'Aufl.', page = 'S.', pages = 'S.',
		['and'] = 'und', andothers = 'u.\u{2009}a.', urlseen = 'besucht am',
		phdthesis = 'Diss.', mathesis = 'Magisterarb.', techreport = 'Techn. Ber.',
		volume = 'Bd.', editor = 'Hrsg.', editors = 'Hrsg.',
		months = { 'Jan.', 'Feb.', 'März', 'Apr.', 'Mai', 'Juni', 'Juli', 'Aug.', 'Sep.', 'Okt.', 'Nov.', 'Dez.' },
	},
	es = {
		['in'] = 'en', byeditor = 'ed. por', edition = 'ed.', page = 'pág.', pages = 'págs.',
		['and'] = 'y', andothers = 'et al.', urlseen = 'visitado',
		phdthesis = 'Tesis doct.', mathesis = 'Tesis de mtría.', techreport = 'inf. téc.',
		volume = 'vol.', editor = 'ed.', editors = 'eds.',
		months = { 'ene.', 'feb.', 'mar.', 'abr.', 'mayo', 'jun.', 'jul.', 'ago.', 'sep.', 'oct.', 'nov.', 'dic.' },
	},
	it = {
		['in'] = 'in', byeditor = 'a cura di', edition = 'ed.', page = 'p.', pages = 'pp.',
		['and'] = 'e', andothers = 'et al.', urlseen = 'visitato il',
		phdthesis = 'tesi di dott.', mathesis = 'tesi di laurea mag.', techreport = 'rapp. tecn.',
		volume = 'vol.', editor = 'cur.', editors = 'cur.',
		months = { 'gen.', 'feb.', 'mar.', 'apr.', 'mag.', 'giu.', 'lug.', 'ago.', 'set.', 'ott.', 'nov.', 'dic.' },
	},
	pt = {
		['in'] = 'em', byeditor = 'ed. por', edition = 'ed.', page = 'p.', pages = 'pp.',
		['and'] = 'e', andothers = 'et al.', urlseen = 'acedido em',
		phdthesis = 'tese de doutoramento', mathesis = 'tese de mestrado', techreport = 'rel. téc.',
		volume = 'vol.', editor = 'ed.', editors = 'eds.',
		months = { 'jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.' },
	},
	['pt-BR'] = {
		['in'] = 'em', byeditor = 'ed. por', edition = 'ed.', page = 'p.', pages = 'pp.',
		['and'] = 'e', andothers = 'et al.', urlseen = 'acesso em',
		phdthesis = 'tese de dout.', mathesis = 'diss. de mestr.', techreport = 'rel. técn.',
		volume = 'vol.', editor = 'ed.', editors = 'eds.',
		months = { 'jan.', 'fev.', 'mar.', 'abr.', 'mai.', 'jun.', 'jul.', 'ago.', 'set.', 'out.', 'nov.', 'dez.' },
	},
	nl = {
		['in'] = 'in', byeditor = 'red. door', edition = 'ed.', page = 'p.', pages = 'p.',
		['and'] = 'en', andothers = 'e.a.', urlseen = 'bezocht op',
		phdthesis = 'proefschrift', mathesis = 'masterscriptie', techreport = 'tech. rap.',
		volume = 'deel', editor = 'red.', editors = 'red.',
		months = { 'jan', 'feb', 'mrt', 'apr', 'mei', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'dec' },
	},
}

local function capitalized(word)
	return text.upper(text.sub(word, 1, 1)) .. text.sub(word, 2)
end

-- The options given to biblatex in the preamble: \usepackage[…]{biblatex}
-- and \ExecuteBibliographyOptions{…}.
local function optionsOf(preamble)
	local options = {}
	local function collect(list)
		for item in list:gmatch('[^,]+') do
			local key, value = item:match('^%s*([%w]+)%s*=%s*(.-)%s*$')
			if key then
				options[key] = value
			else
				local flag = item:match('^%s*([%w]+)%s*$')
				if flag then options[flag] = 'true' end
			end
		end
	end
	for list in preamble:gmatch('\\usepackage%s*%[([^%]]*)%]%s*{biblatex}') do collect(list) end
	for list in preamble:gmatch('\\ExecuteBibliographyOptions%s*(%b{})') do collect(list:sub(2, -2)) end
	return options
end

-- Whether the document's English is American (american.lbx), whose
-- punctuation goes inside quotation marks (\uspunctuation): babel's last
-- English, or polyglossia's variant.
local ENGLISHES = {
	english = true, american = true, usenglish = true, british = true,
	ukenglish = true, canadian = true, australian = true, newzealand = true,
}
local function usPunctuation(preamble)
	local main = preamble:match('main%s*=%s*(%a+)')
	if main then return main:lower() == 'american' or main:lower() == 'usenglish' end
	local options = {}
	for _, pattern in ipairs({
		'\\documentclass%s*%[([^%]]*)%]',
		'\\usepackage%s*%[([^%]]*)%]%s*{babel}',
	}) do
		for option in (preamble:match(pattern) or ''):gmatch('[^,%s]+') do
			options[#options + 1] = option:lower()
		end
	end
	for index = #options, 1, -1 do
		if ENGLISHES[options[index]] then
			return options[index] == 'american' or options[index] == 'usenglish'
		end
	end
	local variant = preamble:match('\\set%a+language%s*%[[^%]]*variant%s*=%s*(%a+)')
	return variant == 'american' or variant == 'us'
end

-- Whether biblatex makes the bibliography (its .bbl holds entries, not a
-- list), and of which kind its labels are: 'numeric', 'alphabetic', or nil
-- for the styles left to citeproc.
function M.family(preamble, bbl)
	if not bbl:find('\\refsection{', 1, true) then return nil end
	if not preamble:find('{biblatex}', 1, true) then return nil end
	local options = optionsOf(preamble)
	local style = options.citestyle or options.style or 'numeric'
	if style:match('^alphabetic') or style:match('^trad%-alpha') then return 'alphabetic' end
	for _, pattern in ipairs({
		'^numeric', '^ieee', '^trad%-', '^phys', '^chem%-', '^nature', '^science',
		'^vancouver', '^lncs', '^nejm',
	}) do
		if style:match(pattern) then return 'numeric' end
	end
	return nil
end

-- The \entry blocks of refsection 0's first list (the bibliography's
-- order), parsed.
local function entriesOf(bbl, plain)
	local section = bbl:match('\\refsection{0}(.-)\\endrefsection') or bbl
	local list = section:match('\\datalist%b[]%b{}(.-)\\enddatalist') or section
	local entries = {}
	for body in list:gmatch('\\entry(.-)\\endentry') do
		local key, kind = body:match('^%s*(%b{})%s*(%b{})')
		if key then
			local entry = {
				key = key:sub(2, -2),
				kind = kind:sub(2, -2),
				fields = {}, names = {}, lists = {}, verbs = {}, ranges = {}, flags = {},
			}
			for name, value in body:gmatch('\\field(%b{})(%b{})') do
				entry.fields[name:sub(2, -2)] = value:sub(2, -2)
			end
			for role, group in body:gmatch('\\name(%b{})%b{}%b{}%s*(%b{})') do
				local people = {}
				for person in group:sub(2, -2):gmatch('%b{}') do
					local parts = person:sub(2, -2):match('^%s*%b{}%s*(%b{})')
					if parts then
						local who = {}
						for part, value in parts:gmatch('(%a+)=(%b{})') do
							who[part] = plain(value:sub(2, -2))
						end
						if who.family or who.given then people[#people + 1] = who end
					end
				end
				entry.names[role:sub(2, -2)] = people
			end
			for name, group in body:gmatch('\\list(%b{})%b{}%s*(%b{})') do
				local items = {}
				for item in group:sub(2, -2):gmatch('%b{}') do
					items[#items + 1] = plain(item:sub(2, -2))
				end
				entry.lists[name:sub(2, -2)] = items
			end
			for name, value in body:gmatch('\\verb(%b{})%s*\\verb (.-)%s*\\endverb') do
				entry.verbs[name:sub(2, -2)] = value
			end
			for name, count in body:gmatch('\\range(%b{})(%b{})') do
				entry.ranges[name:sub(2, -2)] = tonumber(count:sub(2, -2))
			end
			for name in body:gmatch('\\true(%b{})') do
				entry.flags[name:sub(2, -2)] = true
			end
			entries[#entries + 1] = entry
		end
	end
	return entries
end

--[[
context: {
  bbl, aux       the .bbl and the main .aux, as text
  preamble       the preamble's code (docx.lua)
  lang           the document's language (BCP 47)
  texInlines     LaTeX to Pandoc inlines
}
]]
function M.new(context)
	local lang = context.lang or 'en'
	local base = lang:match('^(%a+)') or 'en'
	local w = WORDS[lang] or WORDS[base] or WORDS.en
	local french = base == 'fr'
	-- english.lbx's dates and final comma, which british.lbx changes.
	local american = base == 'en' and lang ~= 'en-GB'
	local inside = base == 'en' and usPunctuation(context.preamble)
	local family = M.family(context.preamble, context.bbl)
	local options = optionsOf(context.preamble)
	local style = options.citestyle or options.style or 'numeric'
	local compress = style:match('comp') ~= nil or style:match('^ieee') ~= nil
		or style:match('^phys') ~= nil or style:match('^chem%-') ~= nil
	local sortcites = options.sortcites == 'true'
		or (options.sortcites == nil and (compress or family == 'alphabetic'))
	local function count(name, fallback)
		return tonumber(options[name] or '') or tonumber(options[fallback] or '')
	end
	local maxbib = count('maxbibnames', 'maxnames') or 3
	local minbib = count('minbibnames', 'minnames') or 1
	local maxcite = count('maxcitenames', 'maxnames') or 3
	local mincite = count('mincitenames', 'minnames') or 1
	local initials = options.giveninits == 'true' or options.firstinits == 'true'
	local shows = function(name) return options[name] ~= 'false' end

	-- French: a space before colons, a hyphen in ranges (french.lbx).
	local colon = french and '\u{a0}:' or ':'
	local dash = french and '-' or '–'

	local function cleaned(tex)
		return (tex
			:gsub('\\bibrangedash%s*', dash)
			:gsub('\\bibrangessep%s*', ', ')
			:gsub('\\bibinitperiod%s*', '.')
			:gsub('\\bibinitdelim%s*', '\u{a0}')
			:gsub('\\bibinithyphendelim%s*', '.-')
			:gsub('\\bibnamedelim%a%s*', ' ')
			:gsub('\\addabbrvspace%s*', ' ')
			:gsub('\\addnbspace%s*', '\u{a0}')
			:gsub('\\adddot%s*', '.'))
	end
	local function inlines(tex)
		return context.texInlines(cleaned(tex))
	end
	local function plain(tex)
		return utils.stringify(inlines(tex))
	end

	local entries = entriesOf(context.bbl, plain)
	local byKey = {}
	for index, entry in ipairs(entries) do
		entry.index = index
		byKey[entry.key] = entry
	end

	-- The labels, as biblatex gave them.
	local numbers = {}
	for _, key, section, _, value in (context.aux or ''):gmatch('\\abx@aux@number(%b{})(%b{})(%b{})(%b{})(%b{})') do
		if section == '{0}' then numbers[key:sub(2, -2)] = value:sub(2, -2) end
	end
	local defer = next(numbers) ~= nil
	for _, entry in ipairs(entries) do
		if family == 'alphabetic' then
			local label = entry.fields.labelalpha and plain(entry.fields.labelalpha) or entry.key
			local extra = tonumber(entry.fields.extraalpha or '')
			if extra then label = label .. string.char(96 + extra) end
			entry.label = label
		elseif defer then
			entry.label = numbers[entry.key]
			entry.number = tonumber(entry.label or '')
		else
			entry.label = tostring(entry.index)
			entry.number = entry.index
		end
	end

	-- Names: given then family, as the standard style's lists; family names
	-- alone in citations.
	local function joined(items)
		if #items == 0 then return nil end
		if #items == 1 then return items[1] end
		if #items == 2 then return items[1] .. ' ' .. w['and'] .. ' ' .. items[2] end
		return table.concat(items, ', ', 1, #items - 1)
			.. (american and ',' or '') .. ' ' .. w['and'] .. ' ' .. items[#items]
	end
	local function fullName(person)
		local parts = {}
		local given = initials and person.giveni or person.given
		if given then parts[#parts + 1] = given end
		if person.prefix then parts[#parts + 1] = person.prefix end
		if person.family then parts[#parts + 1] = person.family end
		local name = table.concat(parts, ' ')
		if person.suffix then name = name .. ', ' .. person.suffix end
		return name
	end
	local function familyName(person)
		return person.family or person.given or ''
	end
	local function namesOf(people, more, max, min, format)
		if not people or #people == 0 then return nil end
		local shown = #people
		if shown > max then
			shown = min
			more = true
		end
		local items = {}
		for index = 1, shown do items[index] = format(people[index]) end
		local value = joined(items)
		if more then value = value .. ' ' .. w.andothers end
		return value
	end
	local function labelName(entry)
		local source = entry.fields.labelnamesource or 'author'
		local people = entry.names[source] or entry.names.author or entry.names.editor
		return namesOf(people, entry.flags['more' .. source], maxcite, mincite, familyName)
	end

	-- Pieces of an entry.
	local function concat(...)
		local out = pandoc.Inlines({})
		for _, part in ipairs({ ... }) do
			if type(part) == 'string' then
				if part ~= '' then out:insert(pandoc.Str(part)) end
			elseif part then
				out:extend(part)
			end
		end
		return out
	end
	local QUOTED = {
		article = true, inbook = true, incollection = true, inproceedings = true,
		patent = true, thesis = true, unpublished = true,
	}
	local function titleOf(entry)
		local title = entry.fields.title
		if not title then return nil end
		local value = inlines(title)
		if entry.fields.subtitle then
			value = concat(value, '. ', inlines(entry.fields.subtitle))
		end
		if entry.fields.titleaddon then
			value = concat(value, '. ', inlines(entry.fields.titleaddon))
		end
		if QUOTED[entry.kind] then return pandoc.Inlines({ pandoc.Quoted('DoubleQuote', value) }) end
		return pandoc.Inlines({ pandoc.Emph(value) })
	end
	local function dateOf(entry, prefix)
		prefix = prefix or ''
		local year = entry.fields[prefix .. 'year']
		if not year then return nil end
		local month = tonumber(entry.fields[prefix .. 'month'] or '')
		local day = tonumber(entry.fields[prefix .. 'day'] or '')
		if not month then return year end
		local name = w.months[month] or tostring(month)
		if american then
			return name .. (day and (' ' .. day .. ',') or '') .. ' ' .. year
		end
		if base == 'de' then
			return (day and (day .. '. ') or '') .. name .. ' ' .. year
		end
		return (day and (day .. ' ') or '') .. name .. ' ' .. year
	end
	local function shortDate(entry, prefix)
		local year = entry.fields[prefix .. 'year']
		local month = tonumber(entry.fields[prefix .. 'month'] or '')
		local day = tonumber(entry.fields[prefix .. 'day'] or '')
		if not (year and month and day) then return dateOf(entry, prefix) end
		local dd, mm = string.format('%02d', day), string.format('%02d', month)
		if american then return mm .. '/' .. dd .. '/' .. year end
		if base == 'de' then return dd .. '.' .. mm .. '.' .. year end
		return dd .. '/' .. mm .. '/' .. year
	end
	local function listOf(entry, name)
		local items = entry.lists[name]
		if not items or #items == 0 then return nil end
		local value = joined(items)
		if entry.flags['more' .. name] then value = value .. ' ' .. w.andothers end
		return value
	end
	local function pagesOf(entry)
		local pages = entry.fields.pages
		if not pages then return nil end
		local word = entry.ranges.pages == 1 and w.page or w.pages
		return word .. '\u{a0}' .. plain(pages)
	end
	-- "Location: Publisher, date", as the standard style's
	-- publisher+location+date.
	local function publication(entry, who)
		local places = listOf(entry, 'location')
		local by = who and listOf(entry, who)
		local value = ''
		if places and by then
			value = places .. colon .. ' ' .. by
		else
			value = places or by or ''
		end
		local date = dateOf(entry)
		if date then value = value ~= '' and (value .. ', ' .. date) or date end
		return value ~= '' and value or nil
	end
	local function ordinal(number)
		if base == 'en' then
			local last, tens = number % 10, number % 100
			local suffix = (tens >= 11 and tens <= 13) and 'th'
				or ({ 'st', 'nd', 'rd' })[last] or 'th'
			return pandoc.Inlines({ pandoc.Str(number .. suffix) })
		end
		if french then
			return pandoc.Inlines({
				pandoc.Str(tostring(number)),
				pandoc.Superscript({ pandoc.Str(number == 1 and 're' or 'e') }),
			})
		end
		return pandoc.Inlines({ pandoc.Str(number .. '.') })
	end
	local function editionOf(entry)
		local edition = entry.fields.edition
		if not edition then return nil end
		local number = tonumber(edition)
		if number then return concat(ordinal(number), ' ' .. w.edition) end
		return inlines(edition)
	end
	local function acronym(name)
		return pandoc.SmallCaps({ pandoc.Str(name) })
	end
	local function link(target, label)
		return pandoc.Link({ pandoc.Str(label or target) }, target)
	end
	-- doi, eprint, url, as the standard style's doi+eprint+url.
	local function online(entry, add)
		local doi = entry.verbs.doi or entry.fields.doi
		if doi and shows('doi') then
			add(concat({ acronym('doi') }, colon .. ' ', { link('https://doi.org/' .. doi, doi) }))
		end
		local eprint = entry.verbs.eprint or entry.fields.eprint
		if eprint and shows('eprint') then
			local kind = entry.fields.eprinttype or 'eprint'
			if kind:lower() == 'arxiv' then kind = 'arXiv' end
			add(concat(kind .. colon .. ' ' .. eprint))
		end
		local url = entry.verbs.url
		if url and shows('url') then
			local value = concat({ acronym('url') }, colon .. ' ', { link(url) })
			local seen = entry.fields.urlyear and shortDate(entry, 'url')
			if seen then value = concat(value, ' (' .. w.urlseen .. ' ' .. seen .. ')') end
			add(value)
		end
	end

	-- An entry as the standard style writes it: its units, each ending with
	-- a period.
	local function entryInlines(entry)
		local units = {}
		local function add(value)
			if value == nil then return end
			if type(value) == 'string' then value = pandoc.Inlines({ pandoc.Str(value) }) end
			if #value > 0 then units[#units + 1] = value end
		end
		local kind = entry.kind
		local inner = kind == 'inbook' or kind == 'incollection' or kind == 'inproceedings'
			or kind == 'bookinbook' or kind == 'inreference' or kind == 'suppbook'
			or kind == 'suppcollection'
		local authors = namesOf(entry.names.author, entry.flags.moreauthor, maxbib, minbib, fullName)
		local editors = namesOf(entry.names.editor, entry.flags.moreeditor, maxbib, minbib, fullName)
		local byEditors = editors and capitalized(w.byeditor) .. ' ' .. editors
		-- French's \smartof: "de", or "d’" before a vowel.
		if french and editors and ('AEIOUYÀÂÉÈÊÎÔaeiouyàâéèêîô'):find(text.sub(editors, 1, 1), 1, true) then
			byEditors = capitalized(w.byeditor):gsub(' de$', ' d’') .. editors
		end
		if authors then
			add(authors)
		elseif editors and not inner then
			add(editors .. ', ' .. (#entry.names.editor > 1 and w.editors or w.editor))
			byEditors = nil
		end
		add(titleOf(entry))

		if kind == 'article' or kind == 'periodical' then
			local journal = entry.fields.journaltitle or entry.fields.journal
			local value = pandoc.Inlines({})
			if journal then
				value = concat(capitalized(w['in']) .. colon .. ' ', { pandoc.Emph(inlines(journal)) })
			end
			local volume = entry.fields.volume
			local number = entry.fields.number
			if volume then
				value = concat(value, ' ' .. plain(volume) .. (number and ('.' .. plain(number)) or ''))
			elseif number then
				value = concat(value, ' ' .. plain(number))
			end
			local date = dateOf(entry)
			if date then value = concat(value, ' (' .. date .. ')') end
			local pages = pagesOf(entry)
			if pages then value = concat(value, ', ' .. pages) end
			add(value)
			add(entry.fields.note and inlines(entry.fields.note))
			if entry.fields.issn and shows('isbn') then
				add(concat({ acronym('issn') }, colon .. ' ' .. entry.fields.issn))
			end
		elseif inner then
			local book = entry.fields.booktitle or entry.fields.maintitle
			if book then
				local value = concat(capitalized(w['in']) .. colon .. ' ', { pandoc.Emph(inlines(book)) })
				if entry.fields.booksubtitle then
					value = concat(value, '. ', { pandoc.Emph(inlines(entry.fields.booksubtitle)) })
				end
				add(value)
			end
			add(byEditors)
			add(editionOf(entry))
			if entry.fields.volume then add(capitalized(w.volume) .. '\u{a0}' .. plain(entry.fields.volume)) end
			if entry.fields.series then
				add(plain(entry.fields.series) .. (entry.fields.number and (' ' .. plain(entry.fields.number)) or ''))
			end
			add(entry.fields.note and inlines(entry.fields.note))
			local value = publication(entry, entry.lists.publisher and 'publisher' or 'organization')
			local pages = pagesOf(entry)
			if pages then value = value and (value .. ', ' .. pages) or pages end
			add(value)
			if entry.fields.isbn and shows('isbn') then
				add(concat({ acronym('isbn') }, colon .. ' ' .. entry.fields.isbn))
			end
		elseif kind == 'thesis' then
			local thesis = entry.fields.type
			if thesis == 'phdthesis' or thesis == 'mathesis' then
				add(capitalized(w[thesis]))
			elseif thesis then
				add(inlines(thesis))
			end
			add(entry.fields.note and inlines(entry.fields.note))
			add(publication(entry, 'institution'))
		elseif kind == 'report' then
			local report = entry.fields.type
			local value = report == 'techreport' and capitalized(w.techreport)
				or (report and plain(report)) or nil
			if entry.fields.number then
				value = (value and (value .. ' ') or '') .. plain(entry.fields.number)
			end
			add(value)
			add(entry.fields.version and plain(entry.fields.version))
			add(entry.fields.note and inlines(entry.fields.note))
			add(publication(entry, 'institution'))
		elseif kind == 'online' then
			add(entry.fields.version and plain(entry.fields.version))
			add(entry.fields.note and inlines(entry.fields.note))
			add(listOf(entry, 'organization'))
			add(dateOf(entry))
		else
			-- Books, collections, proceedings, and what is left (misc,
			-- manual, booklet, unpublished…).
			add(byEditors)
			add(editionOf(entry))
			if entry.fields.volume then add(capitalized(w.volume) .. '\u{a0}' .. plain(entry.fields.volume)) end
			if entry.fields.series then
				add(plain(entry.fields.series) .. (entry.fields.number and (' ' .. plain(entry.fields.number)) or ''))
			end
			add(entry.fields.howpublished and inlines(entry.fields.howpublished))
			if entry.fields.type then add(inlines(entry.fields.type)) end
			add(entry.fields.version and plain(entry.fields.version))
			add(entry.fields.note and inlines(entry.fields.note))
			local who = entry.lists.publisher and 'publisher'
				or entry.lists.organization and 'organization'
				or entry.lists.institution and 'institution'
			add(publication(entry, who))
			if entry.fields.isbn and shows('isbn') then
				add(concat({ acronym('isbn') }, colon .. ' ' .. entry.fields.isbn))
			end
		end
		online(entry, add)
		add(entry.fields.addendum and inlines(entry.fields.addendum))

		-- Units end with a period, unless they end with one already (or a
		-- question or exclamation mark).
		-- American punctuation: inside the closing quotation mark.
		local out = pandoc.Inlines({})
		for index, unit in ipairs(units) do
			if index > 1 then out:insert(pandoc.Space()) end
			local last = utils.stringify(unit)
			for _, mark in ipairs({ '»', '”', '’', '"', '\u{a0}' }) do
				while last:sub(-#mark) == mark do last = last:sub(1, -#mark - 1) end
			end
			local ended = last:match('[%.%?!]$') ~= nil
			local final = unit[#unit]
			if not ended and inside and final.t == 'Quoted' then
				final.content:insert(pandoc.Str('.'))
				ended = true
			end
			out:extend(unit)
			if not ended then out:insert(pandoc.Str('.')) end
		end
		return out
	end

	local self = { family = family }

	-- A postnote that is a page or a range: with "p." as biblatex adds it.
	local function postnote(suffix)
		if suffix == '' then return '' end
		if suffix:match('^[%dIVXLCDMivxlcdm]+$') then return w.page .. '\u{a0}' .. suffix end
		if suffix:match('^[%dIVXLCDMivxlcdm]+%s*[%-–]+%s*[%dIVXLCDMivxlcdm]+$') then
			return w.pages .. '\u{a0}' .. suffix:gsub('%s*[%-–]+%s*', dash)
		end
		return suffix
	end

	-- Numbers in order, runs of three or more as ranges (numeric-comp).
	local function labelsOf(parts)
		local labels = {}
		for _, part in ipairs(parts) do labels[#labels + 1] = part end
		if sortcites then
			table.sort(labels, function(a, b)
				if a.number and b.number then return a.number < b.number end
				return a.label < b.label
			end)
		end
		local out = {}
		local index = 1
		while index <= #labels do
			local last = index
			if compress and labels[index].number then
				while labels[last + 1] and labels[last + 1].number
					and labels[last + 1].number == labels[last].number + 1 do
					last = last + 1
				end
			end
			if last - index >= 2 then
				out[#out + 1] = labels[index].label .. dash .. labels[last].label
				index = last + 1
			else
				out[#out + 1] = labels[index].label
				index = index + 1
			end
		end
		return table.concat(out, family == 'alphabetic' and '; ' or ', ')
	end

	-- A citation as biblatex writes it, from its command.
	function self.cite(cite)
		local command = ''
		local raw = cite.content[1]
		if raw and raw.t == 'RawInline' then command = raw.text:match('^\\(%a+)') or '' end
		local parts = {}
		local prefix, suffix = '', ''
		for index, citation in ipairs(cite.citations) do
			local entry = byKey[citation.id]
			parts[#parts + 1] = {
				entry = entry,
				label = entry and entry.label or citation.id,
				number = entry and entry.number,
			}
			if index == 1 then prefix = utils.stringify(citation.prefix) end
			if index == #cite.citations then suffix = postnote(utils.stringify(citation.suffix)) end
		end
		local function around(value)
			if prefix ~= '' then value = prefix .. ' ' .. value end
			if suffix ~= '' then value = value .. ', ' .. suffix end
			return value
		end
		local lower = command:lower()
		if lower == 'citeauthor' then
			local names = {}
			for _, part in ipairs(parts) do
				names[#names + 1] = part.entry and labelName(part.entry) or part.label
			end
			local value = table.concat(names, ', ')
			return pandoc.Inlines({ pandoc.Str(command == 'Citeauthor' and capitalized(value) or value) })
		end
		if lower == 'citeyear' or lower == 'citedate' then
			local years = {}
			for _, part in ipairs(parts) do
				years[#years + 1] = part.entry and dateOf(part.entry) or part.label
			end
			return pandoc.Inlines({ pandoc.Str(table.concat(years, ', ')) })
		end
		if lower == 'citetitle' then
			local out = pandoc.Inlines({})
			for index, part in ipairs(parts) do
				if index > 1 then out:insert(pandoc.Str(', ')) end
				out:extend(part.entry and titleOf(part.entry) or { pandoc.Str(part.label) })
			end
			return out
		end
		if lower == 'fullcite' or lower == 'footfullcite' then
			local out = pandoc.Inlines({})
			for index, part in ipairs(parts) do
				if index > 1 then out:insert(pandoc.Str('; ')) end
				out:extend(part.entry and entryInlines(part.entry) or { pandoc.Str(part.label) })
			end
			return out
		end
		if lower == 'textcite' or lower == 'textcites' then
			local pieces = {}
			for index, part in ipairs(parts) do
				local label = part.label
				if index == 1 and prefix ~= '' then label = prefix .. ' ' .. label end
				if index == #parts and suffix ~= '' then label = label .. ', ' .. suffix end
				local name = part.entry and labelName(part.entry)
				if name and command:sub(1, 1) == 'T' and index == 1 then name = capitalized(name) end
				pieces[#pieces + 1] = (name and (name .. '\u{a0}') or '') .. '[' .. label .. ']'
			end
			return pandoc.Inlines({ pandoc.Str(joined(pieces)) })
		end
		if lower == 'supercite' then
			local labels = {}
			for _, part in ipairs(parts) do labels[#labels + 1] = part.label end
			return pandoc.Inlines({ pandoc.Superscript({ pandoc.Str(table.concat(labels, ',')) }) })
		end
		-- In a note, which Pandoc ends with a period: the labels alone.
		if lower == 'footcite' or lower == 'footcitetext' or lower == 'smartcite' then
			return pandoc.Inlines({ pandoc.Str(around(labelsOf(parts))) })
		end
		return pandoc.Inlines({ pandoc.Str('[' .. around(labelsOf(parts)) .. ']') })
	end

	-- The bibliography: the .bbl's entries, by their labels.
	function self.bibliography(title)
		local listed = {}
		for _, entry in ipairs(entries) do
			if entry.label then listed[#listed + 1] = entry end
		end
		if #listed == 0 then return nil end
		if family == 'numeric' then
			table.sort(listed, function(a, b)
				return (a.number or math.huge) < (b.number or math.huge)
					or ((a.number or math.huge) == (b.number or math.huge) and a.index < b.index)
			end)
		end
		local items = {}
		for _, entry in ipairs(listed) do
			local value = entryInlines(entry)
			value:insert(1, pandoc.Space())
			value:insert(1, pandoc.Str('[' .. entry.label .. ']'))
			items[#items + 1] = pandoc.Div(
				{ pandoc.Para(value) },
				pandoc.Attr('ref-' .. entry.key)
			)
		end
		return {
			pandoc.Header(1, context.texInlines(title), pandoc.Attr('references', { 'unnumbered' })),
			pandoc.Div(items, pandoc.Attr('refs', { 'references' })),
		}
	end

	return self
end

return M
