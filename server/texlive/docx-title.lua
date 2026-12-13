-- server/texlive/docx-title.lua
-- The title page of journal classes for the Word export (docx.lua): Pandoc
-- reads \title and plain \author, not what each class adds. From the
-- document's source, before its first section, this module reads the
-- authors, their affiliations, emails and the corresponding author, notes
-- about them, and the keywords, as these classes write them:
--
-- - with marks: elsarticle and Elsevier's CAS (\author[a,b], \affiliation[a]
--   with organization={…} or text, \ead, \corref/\cormark, \cortext),
--   Springer Nature's sn-jnl (\author*[1], \affil[1], \fnm, \sur, \orgname…),
--   OUP's (\author[1,$\ast$], \address[1], \corresp), BMC's (\author[addressref=…,
--   email=…], \address[id=…]) and authblk (\author[1], \affil[1]);
-- - in sequence, an affiliation for the authors since the last one: ACM's
--   acmart (\affiliation{\institution…}), REVTeX, amsart (\address),
--   elsarticle without marks;
-- - IEEEtran's \IEEEauthorblockN and \IEEEauthorblockA, or its journal
--   style (\IEEEmembership, \thanks); LNCS's \inst and \institute.
--
-- M.read(source) gives { authors = { { name, marks, emails, corresponding,
-- notes } }, affiliations = { { key, text } }, correspondence, keywords,
-- abstract (\abstract{…}, which Pandoc does not read) }, in TeX, or nil
-- when the document has nothing Pandoc does not read itself.

local M = {}

local function spaced(tex, at)
	return tex:match('^%s*()', at)
end

-- {…} from at, braces balanced: its content, and where it ends.
local function braced(tex, at)
	if tex:sub(at, at) ~= '{' then return nil, at end
	local depth, index = 0, at
	while index <= #tex do
		local char = tex:sub(index, index)
		if char == '\\' then
			index = index + 1
		elseif char == '{' then
			depth = depth + 1
		elseif char == '}' then
			depth = depth - 1
			if depth == 0 then return tex:sub(at + 1, index - 1), index + 1 end
		end
		index = index + 1
	end
	return nil, at
end

-- […] from at, outside braces.
local function bracketed(tex, at)
	if tex:sub(at, at) ~= '[' then return nil, at end
	local depth, index = 0, at + 1
	while index <= #tex do
		local char = tex:sub(index, index)
		if char == '\\' then
			index = index + 1
		elseif char == '{' then
			depth = depth + 1
		elseif char == '}' then
			depth = depth - 1
		elseif char == ']' and depth == 0 then
			return tex:sub(at + 1, index - 1), index + 1
		end
		index = index + 1
	end
	return nil, at
end

-- \name*[options]{argument}: what follows the command's name.
local function argumentsAt(tex, at)
	local star = tex:sub(at, at) == '*'
	if star then at = at + 1 end
	local options, argument
	local next = spaced(tex, at)
	if tex:sub(next, next) == '[' then
		options, at = bracketed(tex, next)
		next = spaced(tex, at)
	end
	if tex:sub(next, next) == '{' then argument, at = braced(tex, next) end
	return star, options, argument, at
end

-- A command being defined (\newcommand{\keywords}…), not used.
local function defined(tex, at)
	local before = tex:sub(math.max(1, at - 40), at - 1)
	return before:match('\\%a*command%*?%s*{?%s*$') ~= nil
		or before:match('\\def%s*$') ~= nil or before:match('\\let%s*$') ~= nil
end

-- The commands of `wanted`, in order, outside the arguments of others.
local function commands(tex, wanted)
	local found, at = {}, 1
	while true do
		local start, finish, name = tex:find('\\(%a+)', at)
		if not start then break end
		at = finish + 1
		if wanted[name] and not defined(tex, start) then
			local star, options, argument, after = argumentsAt(tex, finish + 1)
			if argument or options then
				-- CAS's \author[1]{Name}[orcid=…].
				if name == 'author' and argument then
					local next = spaced(tex, after)
					if tex:sub(next, next) == '[' then
						local _, past = bracketed(tex, next)
						after = past
					end
				end
				found[#found + 1] = { name = name, star = star, options = options, argument = argument }
				at = after
			end
		end
	end
	return found
end

-- Each command \name[…]{…} the function rewrites (nil keeps it).
local function rewrite(tex, change)
	local out, at = {}, 1
	while true do
		local start, finish, name = tex:find('\\(%a+)', at)
		if not start then break end
		local star, options, argument, after = argumentsAt(tex, finish + 1)
		local replacement = change(name, options, argument, star)
		if replacement then
			out[#out + 1] = tex:sub(at, start - 1) .. replacement
			at = (argument or options) and after or finish + 1
		else
			out[#out + 1] = tex:sub(at, finish)
			at = finish + 1
		end
	end
	out[#out + 1] = tex:sub(at)
	return table.concat(out)
end

local function trim(text)
	return (text:gsub('^%s+', ''):gsub('%s+$', ''))
end

-- The parts of an address (\orgname{…}, \city{…}), joined by commas.
local PART = {
	orgdiv = true, orgname = true, orgaddress = true, street = true, city = true,
	postcode = true, state = true, country = true, institution = true,
	department = true, streetaddress = true, cny = true, position = true,
	addressline = true, postcodesep = false,
}
-- What a name or an address is not: notes, identifiers, marks.
local DROPPED = {
	corref = true, fnref = true, tnoteref = true, orcidID = true, ORCID = true,
	orcid = true, inst = true, IEEEmembership = true, thanks = true, footnote = true,
	inits = true, IEEEauthorrefmark = true, authornote = true, cormark = true,
	footnotemark = true, textsuperscript = true,
}
local NAME_PARTS = { fnm = true, sur = true, snm = true, spfx = true, pfx = true, sfx = true, particle = true }

local function cleaned(tex)
	local text = rewrite(tex, function(name, _, argument)
		if DROPPED[name] then return '' end
		if PART[name] and argument then return '\1' .. cleaned(argument) .. '\1' end
		if NAME_PARTS[name] and argument then return cleaned(argument) end
		if name == 'email' and argument then return '\1' .. argument .. '\1' end
		if name == 'newline' then return '\1' end
		return nil
	end)
	text = text:gsub('\\\\%s*%b[]', '\1'):gsub('\\\\', '\1')
	return text
end

local function joined(text)
	text = text:gsub('[%s,]*\1[%s,\1]*', ', '):gsub('^,%s*', ''):gsub(',%s*$', '')
	return trim(text:gsub('%s+', ' '))
end

-- organization={…},city={…}: elsarticle's address, its values in order.
local function keyValues(text)
	if not text:match('^%s*%a+%s*=') then return nil end
	local values, at = {}, 1
	while at <= #text do
		local key, past = text:match('^%s*([%a%-]+)%s*=%s*()', at)
		if not key then break end
		local value
		if text:sub(past, past) == '{' then
			value, at = braced(text, past)
			if not value then break end
		else
			value = text:match('^([^,]*)', past)
			at = past + #value
		end
		values[#values + 1] = { key = key, value = trim(value) }
		at = text:match('^%s*,?()', at)
	end
	return values
end

local function addressOf(tex)
	local values = keyValues(tex)
	if values then
		local parts = {}
		for _, pair in ipairs(values) do
			if pair.value ~= '' then parts[#parts + 1] = cleaned(pair.value) end
		end
		return joined(table.concat(parts, '\1'))
	end
	return joined(cleaned(tex))
end

local function nameOf(tex)
	return joined(cleaned((tex:gsub('~', ' '))))
end

local function split(tex, separator)
	local parts, at = {}, 1
	while true do
		local start, finish = tex:find(separator, at)
		if not start then break end
		parts[#parts + 1] = tex:sub(at, start - 1)
		at = finish + 1
	end
	parts[#parts + 1] = tex:sub(at)
	local kept = {}
	for _, part in ipairs(parts) do
		if trim(part) ~= '' then kept[#kept + 1] = part end
	end
	return kept
end

local function marksOf(options)
	local marks = {}
	for mark in (options or ''):gmatch('[^,]+') do
		mark = trim(mark)
		if mark ~= '' then marks[#marks + 1] = mark end
	end
	return marks
end

-- BMC's \author[addressref={aff1,aff2},corref={aff1},email={…}].
local function bmcOptions(options)
	local values = keyValues(options or '')
	if not values then return nil end
	local found = {}
	for _, pair in ipairs(values) do found[pair.key] = pair.value end
	if not (found.addressref or found.email or found.corref or found.id) then return nil end
	return found
end

local KEYWORD_ENVIRONMENTS = { 'keyword', 'keywords', 'IEEEkeywords' }

local function keywordsOf(region)
	local texts = {}
	for _, environment in ipairs(KEYWORD_ENVIRONMENTS) do
		local body = region:match('\\begin{' .. environment .. '}(.-)\\end{' .. environment .. '}')
		if body then texts[#texts + 1] = body end
	end
	for _, command in ipairs(commands(region, { keywords = true })) do
		if command.argument then texts[#texts + 1] = command.argument end
	end
	local keywords = {}
	for _, text in ipairs(texts) do
		local parts
		if text:find('\\sep%f[%A]') then
			parts = split(text, '\\sep%f[%A]')
		elseif text:find('\\kwd%f[%A]') then
			parts = {}
			for _, command in ipairs(commands(text, { kwd = true })) do
				parts[#parts + 1] = command.argument or ''
			end
		elseif text:find('\\and%f[%A]') then
			parts = split(text, '\\and%f[%A]')
		else
			parts = split(text, '[,;]')
		end
		for _, part in ipairs(parts) do
			local keyword = nameOf(part):gsub('[%.;,]$', '')
			if keyword ~= '' then keywords[#keywords + 1] = keyword end
		end
	end
	return keywords
end

-- IEEEtran: \author{\IEEEauthorblockN{…}\IEEEauthorblockA{…} \and …}, or
-- its journal style: names, memberships, and \thanks.
local function ieee(argument, front)
	if argument:find('\\IEEEauthorblockN') then
		for _, block in ipairs(split(argument, '\\and%f[%A]')) do
			local found = commands(block, { IEEEauthorblockN = true, IEEEauthorblockA = true })
			local names, address = {}, nil
			for _, command in ipairs(found) do
				if command.name == 'IEEEauthorblockN' then
					for _, line in ipairs(split(command.argument or '', '\\\\')) do
						for _, name in ipairs(split(line, '%f[%a]and%f[%A]')) do
							for _, part in ipairs(split(name, ',')) do names[#names + 1] = nameOf(part) end
						end
					end
				elseif not address then
					address = addressOf(command.argument or '')
				end
			end
			local key
			if address and address ~= '' then
				for _, affiliation in ipairs(front.affiliations) do
					if affiliation.text == address then key = affiliation.key end
				end
				if not key then
					key = tostring(#front.affiliations + 1)
					front.affiliations[#front.affiliations + 1] = { key = key, text = address }
				end
			end
			for _, name in ipairs(names) do
				if name ~= '' then
					front.authors[#front.authors + 1] = { name = name, marks = { key }, emails = {}, notes = {} }
				end
			end
		end
		return
	end
	local names = nameOf(argument):gsub('%f[%a]and%f[%A]', ',')
	for _, name in ipairs(split(names, ',')) do
		name = trim(name)
		if name ~= '' then
			front.authors[#front.authors + 1] = { name = name, marks = {}, emails = {}, notes = {} }
		end
	end
	-- The notes, after the names, as LaTeX writes them.
	local last = front.authors[#front.authors]
	for _, command in ipairs(commands(argument, { thanks = true })) do
		if last then table.insert(last.notes, command.argument) end
	end
end

local AFFILIATIONS = {
	affiliation = true, address = true, affil = true, altaffiliation = true,
	additionalaffiliation = true,
}

function M.read(source)
	local region = source:match('^(.-)\\section%*?%s*[%[{]') or source
	region = region:match('^(.-)\\chapter%*?%s*[%[{]') or region
	local front = { authors = {}, affiliations = {}, keywords = keywordsOf(region) }
	local found = commands(region, {
		author = true, affiliation = true, address = true, affil = true, altaffiliation = true,
		additionalaffiliation = true, institute = true, ead = true, email = true, cormark = true,
		cortext = true, corresp = true, fntext = true, authornote = true, thanks = true,
		abstract = true,
	})
	local class = region:match('\\documentclass%s*%b[]%s*{%s*([%w%-]+)%s*}')
		or region:match('\\documentclass%s*{%s*([%w%-]+)%s*}')
	-- IEEEtran's names, which Pandoc reads as one or none.
	local ieeeClass = class == 'IEEEtran'
	local marked, special, institute = false, false, false
	for _, command in ipairs(found) do
		if command.name == 'institute' then institute = true end
		if AFFILIATIONS[command.name] and command.options and command.name ~= 'altaffiliation' then
			marked = true
		end
		if command.name == 'institute'
			or (command.name == 'author' and (ieeeClass or (command.argument or ''):find('\\IEEE'))) then
			special = true
		end
	end
	local correspondence = {}
	local group, afterAffiliation = 1, false
	local function last() return front.authors[#front.authors] end
	local function affiliationKey(text)
		for _, affiliation in ipairs(front.affiliations) do
			if affiliation.text == text then return affiliation.key end
		end
		local key = tostring(#front.affiliations + 1)
		front.affiliations[#front.affiliations + 1] = { key = key, text = text }
		return key
	end

	for _, command in ipairs(found) do
		local name, argument = command.name, command.argument
		if name == 'author' and argument then
			if ieeeClass or argument:find('\\IEEE') then
				ieee(argument, front)
			else
				if afterAffiliation then group = #front.authors + 1 end
				afterAffiliation = false
				local bmc = bmcOptions(command.options)
				for _, part in ipairs(split(argument, '\\and%f[%A]')) do
					local marks = bmc and marksOf(bmc.addressref) or marksOf(command.options)
					for _, inst in ipairs(commands(part, { inst = true })) do
						for _, mark in ipairs(marksOf(inst.argument)) do marks[#marks + 1] = mark end
					end
					local notes, footnotes = {}, {}
					for _, thanks in ipairs(commands(part, { thanks = true })) do
						notes[#notes + 1] = thanks.argument
					end
					for list in part:gmatch('\\fnref%s*(%b{})') do
						for _, label in ipairs(marksOf(list:sub(2, -2))) do footnotes[label] = true end
					end
					local author = {
						name = nameOf(part),
						marks = marks,
						emails = bmc and bmc.email and { bmc.email } or {},
						corresponding = command.star or part:find('\\corref') ~= nil
							or (bmc and bmc.corref ~= nil) or nil,
						notes = notes,
						footnotes = footnotes,
					}
					-- An empty \author{}, as templates have them, is no one.
					if author.name ~= '' then front.authors[#front.authors + 1] = author end
				end
			end
		elseif name == 'institute' and argument then
			for index, part in ipairs(split(argument, '\\and%f[%A]')) do
				front.affiliations[#front.affiliations + 1] = { key = tostring(index), text = addressOf(part) }
			end
		elseif AFFILIATIONS[name] and argument then
			local text = addressOf(argument)
			local bmc = bmcOptions(command.options)
			if name == 'altaffiliation' or name == 'additionalaffiliation' then
				-- REVTeX's \altaffiliation[Also at ]{…}.
				-- After the author's own affiliation, which comes later.
				text = addressOf((command.options or '') .. argument)
				if last() then
					last().also = last().also or {}
					table.insert(last().also, affiliationKey(text))
				end
			elseif marked and (command.options or bmc) then
				front.affiliations[#front.affiliations + 1] = {
					key = trim(bmc and bmc.id or command.options), text = text,
				}
			else
				local key = affiliationKey(text)
				for index = group, #front.authors do
					table.insert(front.authors[index].marks, key)
				end
				afterAffiliation = true
			end
		elseif (name == 'ead' or name == 'email') and argument and command.options ~= 'url' then
			if last() then table.insert(last().emails, trim(argument)) end
		elseif name == 'cormark' then
			if last() then last().corresponding = true end
		elseif (name == 'cortext' or name == 'corresp') and argument then
			correspondence[trim(command.options or '*')] = argument
			front.correspondence = front.correspondence or argument
		elseif name == 'fntext' and argument then
			-- elsarticle's: for the authors who name it with \fnref.
			local label, any = trim(command.options or ''), false
			for _, author in ipairs(front.authors) do
				if author.footnotes and author.footnotes[label] then
					table.insert(author.notes, argument)
					any = true
				end
			end
			if not any and last() then table.insert(last().notes, argument) end
		elseif (name == 'authornote' or name == 'thanks') and argument then
			if last() then table.insert(last().notes, argument) end
		elseif name == 'abstract' and argument then
			front.abstract = front.abstract or argument
		end
	end

	-- Marks that are no affiliation's: the corresponding author's (OUP's
	-- $\ast$), else left out.
	local keys = {}
	for _, affiliation in ipairs(front.affiliations) do keys[affiliation.key] = true end
	for _, author in ipairs(front.authors) do
		local marks = {}
		for _, mark in ipairs(author.marks) do
			if keys[mark] then
				marks[#marks + 1] = mark
			elseif correspondence[mark] then
				author.corresponding = true
			end
		end
		author.marks = marks
	end

	-- How the class shows the marks (M.numbered).
	if class == 'elsarticle' and marked then
		front.marks = 'elsarticle'
	elseif (class == 'cas-sc' or class == 'cas-dc') and marked then
		front.marks = 'cas'
	elseif marked or institute then
		front.marks = 'given'
	else
		front.marks = 'ordered'
	end

	local anything = #front.affiliations > 0 or #front.keywords > 0
		or front.correspondence ~= nil or front.abstract ~= nil or special
	for _, author in ipairs(front.authors) do
		for _, key in ipairs(author.also or {}) do table.insert(author.marks, key) end
		author.also, author.footnotes = nil, nil
		if #author.emails > 0 or author.corresponding or #author.notes > 0 then anything = true end
	end
	if not anything then return nil end
	if #front.authors == 0 then front.authors = nil end
	return front
end

local function letter(number)
	local text = ''
	while number > 0 do
		number = number - 1
		text = string.char(97 + number % 26) .. text
		number = number // 26
	end
	return text
end

-- The marks as the class shows them: elsarticle's letters in the order of
-- the affiliations, CAS's numbers as letters (2 is b), the document's own
-- with authblk, Springer Nature, OUP or LNCS (when short: 1, a; else
-- numbers), else numbers in the order the authors name them. None when
-- every author has the one affiliation.
function M.numbered(front)
	local used, seen = {}, {}
	for _, author in ipairs(front.authors or {}) do
		for _, mark in ipairs(author.marks) do
			if not seen[mark] then
				seen[mark] = true
				used[#used + 1] = mark
			end
		end
	end
	local declared = {}
	for _, affiliation in ipairs(front.affiliations) do declared[#declared + 1] = affiliation.key end
	local style = front.marks or 'ordered'
	local order, listed = {}, {}
	for _, list in ipairs(style == 'ordered' and { used, declared } or { declared, used }) do
		for _, key in ipairs(list) do
			if not listed[key] then
				listed[key] = true
				order[#order + 1] = key
			end
		end
	end
	local short = true
	for _, key in ipairs(order) do
		if not key:match('^%w%w?$') then short = false end
	end
	local shown = {}
	for index, key in ipairs(order) do
		if style == 'elsarticle' then
			shown[key] = letter(index)
		elseif style == 'cas' then
			shown[key] = letter(tonumber(key) or index)
		elseif style == 'given' and short then
			shown[key] = key
		else
			shown[key] = tostring(index)
		end
	end
	local shared = #front.affiliations == 1
	for _, author in ipairs(front.authors or {}) do
		if #author.marks ~= 1 then shared = false end
	end
	local affiliations = {}
	for _, key in ipairs(order) do
		for _, affiliation in ipairs(front.affiliations) do
			if affiliation.key == key then
				affiliations[#affiliations + 1] = { mark = not shared and shown[key] or nil, text = affiliation.text }
				break
			end
		end
	end
	local authors = {}
	for _, author in ipairs(front.authors or {}) do
		local marks = {}
		if not shared then
			for _, mark in ipairs(author.marks) do marks[#marks + 1] = shown[mark] end
		end
		authors[#authors + 1] = {
			name = author.name, marks = marks, emails = author.emails,
			corresponding = author.corresponding, notes = author.notes,
		}
	end
	return authors, affiliations
end

return M
