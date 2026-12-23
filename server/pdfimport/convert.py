# server/pdfimport/convert.py
# One PDF read by MinerU: its structure (titles, paragraphs, formulas in
# LaTeX, tables, references) and its figures, cut from its pages. A process
# of its own (server.py), so that stopping it, or a PDF that breaks it,
# leaves nothing behind.
#
#   convert.py INPUT.pdf OUTPUT.zip WORK_DIR FIRST LAST MAX_PAGES
#
# FIRST and LAST are pages from 1, LAST 0 for the last one. Prints a line of
# JSON as it goes: {"pages": 12} once it knows how many it reads,
# {"progress": 0.4}, and {"error": code, ...} before ending with 1:
# unreadable, protected, no_such_pages, too_long, failed.
#
# OUTPUT.zip: document.json, MinerU's structured content (pages, each with
# its blocks), and figures/pPAGE-N.png.
import json
import os
import re
import subprocess
import sys
import zipfile

import pypdfium2

# Figures, as a printer would want them, within what a browser opens.
FIGURE_DPI = 300
MAX_FIGURE_SIDE = 3000
MAX_FIGURES = 400
# A figure's box holds its picture closely: a little room around it.
MARGIN = 0.004
PICTURES = {'image', 'chart', 'seal'}
KIT = os.environ.get('MINERU_KIT', 'mineru-kit')
TIER = os.environ.get('MINERU_TIER', 'standard')


def say(**message):
	print(json.dumps(message), flush=True)


def fail(code, **more):
	say(error=code, **more)
	sys.exit(1)


def follow(process):
	"""Tells how far MinerU is, from its progress bars."""
	last = 0.0
	stage = 0
	previous = 0
	tail = b''
	while True:
		chunk = os.read(process.stderr.fileno(), 65536)
		if not chunk:
			break
		pieces = re.split(rb'[\r\n]', tail + chunk)
		tail = pieces.pop()[-2000:]
		for piece in pieces:
			bar = re.search(rb'^(Layout|VLM|OCR|MFR|Table)[^:]*:\s*(\d+)%', piece)
			if not bar:
				continue
			percent = int(bar.group(2))
			if bar.group(1) == b'Layout':
				value = 0.05 * percent / 100
			elif bar.group(1) == b'VLM':
				# Tables and formulas first, then the text.
				if percent < previous:
					stage = 1
				previous = percent
				value = 0.05 + (0.45 * (stage + percent / 100))
			else:
				value = last
			if value > last + 0.01:
				last = value
				say(progress=round(min(value, 0.97), 2))


def blocks_of(document):
	for page in document.get('pages', []):
		for block in page.get('blocks', []):
			yield page, block


def main():
	source, target, work, first, last, most = sys.argv[1:7]
	first, last, most = int(first), int(last), int(most)
	try:
		pdf = pypdfium2.PdfDocument(source)
		total = len(pdf)
	except pypdfium2.PdfiumError as error:
		fail('protected' if 'password' in str(error).lower() else 'unreadable')
	last = min(last or total, total)
	if total == 0 or first < 1 or first > last:
		fail('no_such_pages', total=total)
	if last - first + 1 > most:
		fail('too_long', total=total, most=most)
	say(pages=last - first + 1, total=total)

	parsed = os.path.join(work, 'parsed')
	os.makedirs(parsed, exist_ok=True)
	process = subprocess.Popen(
		[KIT, 'parse', source, '--tier', TIER, '-f', 'zip', '-o', parsed, '-p', f'{first}-{last}'],
		stdin=subprocess.DEVNULL,
		stdout=subprocess.DEVNULL,
		stderr=subprocess.PIPE,
	)
	follow(process)
	archives = [name for name in os.listdir(parsed) if name.endswith('.zip')]
	if process.wait() != 0 or not archives:
		fail('failed')
	with zipfile.ZipFile(os.path.join(parsed, archives[0])) as archive:
		document = json.loads(archive.read('structured_content.json'))

	with zipfile.ZipFile(target, 'w', zipfile.ZIP_DEFLATED) as out:
		count = 0
		for page, block in blocks_of(document):
			block.pop('image_source', None)
			if block.get('type') not in PICTURES or count >= MAX_FIGURES:
				continue
			index = page['page_idx']
			box = block.get('bbox') or []
			if len(box) != 4 or not 0 <= index < total:
				continue
			sheet = pdf[index]
			left, top, right, bottom = (
				max(0, box[0] - MARGIN),
				max(0, box[1] - MARGIN),
				min(1, box[2] + MARGIN),
				min(1, box[3] + MARGIN),
			)
			width, height = sheet.get_size()
			inches = max((right - left) * width, (bottom - top) * height) / 72
			if inches <= 0:
				continue
			dpi = min(FIGURE_DPI, MAX_FIGURE_SIDE / inches)
			picture = sheet.render(
				scale=dpi / 72,
				crop=(left * width, (1 - bottom) * height, (1 - right) * width, top * height),
			).to_pil()
			count += 1
			name = f'figures/p{index + 1}-{count}.png'
			file = os.path.join(work, 'figure.png')
			picture.save(file, optimize=True, dpi=(dpi, dpi))
			out.write(file, name)
			block['figure'] = name
			# Its share of the text's usual width.
			block['width'] = round(right - left, 3)
		out.writestr('document.json', json.dumps(document, ensure_ascii=False))
	say(progress=1)


if __name__ == '__main__':
	main()
