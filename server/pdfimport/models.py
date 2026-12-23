# server/pdfimport/models.py
# Downloads the models of models.txt into the folder given, checks each one's
# SHA-256, and writes the lists by which MinerU knows them complete. For the
# image's build only: the running container has no Internet.
import hashlib
import json
import os
import sys
import urllib.request

LISTS = {
	'MinerU-4_models_onnx': '.mineru_files.json',
	'MinerU2.5-Pro-2605-1.2B-GGUF': '.mineru_complete',
}


def fetch(url, path, checksum):
	for attempt in range(3):
		try:
			digest = hashlib.sha256()
			with urllib.request.urlopen(url, timeout=60) as response, open(path, 'wb') as file:
				while chunk := response.read(1 << 20):
					digest.update(chunk)
					file.write(chunk)
			break
		except OSError:
			if attempt == 2:
				raise
	if digest.hexdigest() != checksum:
		sys.exit(f'{url}: its SHA-256 is {digest.hexdigest()}, not {checksum}')


def main():
	target = sys.argv[1]
	files = {}
	with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'models.txt')) as lines:
		for line in lines:
			if line.startswith('#') or not line.strip():
				continue
			source, folder, name, checksum = line.split()
			repository, revision = source.split('@')
			path = os.path.join(target, folder, name)
			os.makedirs(os.path.dirname(path), exist_ok=True)
			print(folder, name, flush=True)
			fetch(f'https://huggingface.co/{repository}/resolve/{revision}/{name}', path, checksum)
			files.setdefault(folder, {})[name] = os.path.getsize(path)
	for folder, sizes in files.items():
		with open(os.path.join(target, folder, LISTS[folder]), 'w') as file:
			json.dump({'version': 1, 'files': sizes}, file)


if __name__ == '__main__':
	main()
