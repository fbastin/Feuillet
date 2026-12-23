# server/pdfimport/server.py
# Reads PDFs for « Import a PDF » with MinerU (https://github.com/opendatalab/
# MinerU), one at a time: it takes minutes and gigabytes of memory. Only the
# collaboration server reaches it (server/collab/pdfImport.js), on a network
# without Internet (deploy/docker-compose.yml). It keeps a PDF and what it
# made of it until they are deleted, an hour at most, and logs neither their
# names nor what they say.
#
#   GET    /health       {ok, busy, waiting}
#   POST   /jobs?first=1&last=0   the PDF -> 201 {id}, 503 when too many wait
#   GET    /jobs/ID      {state (waiting, running, done, failed), ahead,
#                        progress, pages, error?, total?, most?}
#   GET    /jobs/ID/result        the .zip (convert.py)
#   DELETE /jobs/ID      stops it, and forgets it
import json
import os
import re
import secrets
import shutil
import signal
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit

HOST = os.environ.get('HOST', '0.0.0.0')
PORT = int(os.environ.get('PORT', '8020'))
WORK_DIR = os.environ.get('WORK_DIR', '/work')
MODELS_DIR = os.environ.get('MODELS_DIR', '/models')
MAX_BYTES = int(os.environ.get('MAX_MB', '50')) * 1024 * 1024
MAX_PAGES = int(os.environ.get('MAX_PAGES', '40'))
MAX_WAITING = int(os.environ.get('MAX_WAITING', '4'))
TIMEOUT = int(os.environ.get('TIMEOUT_SECONDS', '3600'))
KEEP = 3600
CONVERT = [sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'convert.py')]

lock = threading.Condition()
jobs = {}


class Job:
	def __init__(self, first, last):
		self.id = secrets.token_urlsafe(18)
		self.dir = os.path.join(WORK_DIR, self.id)
		self.first = first
		self.last = last
		self.state = 'receiving'
		self.told = {}
		self.process = None
		self.at = time.time()

	def path(self, name):
		return os.path.join(self.dir, name)


def log(*parts):
	print(time.strftime('%Y-%m-%dT%H:%M:%S'), '[pdfimport]', *parts, flush=True)


def stop(job):
	process = job.process
	if process and process.poll() is None:
		try:
			os.killpg(process.pid, signal.SIGKILL)
		except ProcessLookupError:
			pass


def forget(job):
	with lock:
		jobs.pop(job.id, None)
		job.state = 'gone'
		stop(job)
		running = job.process is not None
	# The worker removes what it is working on.
	if not running:
		shutil.rmtree(job.dir, ignore_errors=True)


def run(job):
	started = time.time()
	home = job.path('home')
	os.makedirs(home, exist_ok=True)
	env = {
		**os.environ,
		'HOME': home,
		'TMPDIR': job.dir,
		'HF_HUB_OFFLINE': '1',
		'MINERU_TELEMETRY_DISABLED': '1',
		# ONNX Runtime's, on by default, which MinerU's setting leaves on.
		'ORT_DISABLE_TELEMETRY': '1',
		'MINERU_DEVICE_MODE': 'cpu',
	}
	with lock:
		if job.state == 'gone':
			return
		job.process = subprocess.Popen(
			[*CONVERT, job.path('in.pdf'), job.path('out.zip'), job.dir,
				str(job.first), str(job.last), str(MAX_PAGES)],
			stdin=subprocess.DEVNULL,
			stdout=subprocess.PIPE,
			stderr=subprocess.DEVNULL,
			cwd=job.dir,
			env=env,
			start_new_session=True,
		)
	timer = threading.Timer(TIMEOUT, stop, [job])
	timer.start()
	try:
		for line in job.process.stdout:
			try:
				message = json.loads(line)
			except ValueError:
				continue
			with lock:
				job.told.update(message)
		status = job.process.wait()
	finally:
		timer.cancel()
		stop(job)
	seconds = round(time.time() - started)
	with lock:
		if job.state != 'gone':
			done = status == 0 and os.path.exists(job.path('out.zip'))
			job.state = 'done' if done else 'failed'
			if not done:
				job.told.setdefault('error', 'too_slow' if seconds >= TIMEOUT else 'failed')
			job.at = time.time()
		state = job.state
	log(f'{job.told.get("pages", "?")} pages, {state} in {seconds} s')


def work():
	while True:
		with lock:
			waiting = [job for job in jobs.values() if job.state == 'waiting']
			if not waiting:
				lock.wait()
				continue
			job = waiting[0]
			job.state = 'running'
		try:
			run(job)
		except Exception as error:
			log('error:', type(error).__name__)
			with lock:
				if job.state != 'gone':
					job.state = 'failed'
					job.told.setdefault('error', 'failed')
		with lock:
			gone = job.state == 'gone'
			job.process = None
		if gone:
			shutil.rmtree(job.dir, ignore_errors=True)


def sweep():
	while True:
		time.sleep(60)
		for job in list(jobs.values()):
			if job.state in ('done', 'failed') and time.time() - job.at > KEEP:
				forget(job)


class Handler(BaseHTTPRequestHandler):
	protocol_version = 'HTTP/1.1'
	timeout = 120

	def log_message(self, *args):
		pass

	def reply(self, status, body):
		data = json.dumps(body).encode()
		self.send_response(status)
		self.send_header('Content-Type', 'application/json')
		self.send_header('Content-Length', str(len(data)))
		if self.close_connection:
			self.send_header('Connection', 'close')
		self.end_headers()
		self.wfile.write(data)

	def job(self, path):
		match = re.fullmatch(r'/jobs/([\w-]{10,60})(/result)?', path)
		return (jobs.get(match.group(1)), bool(match.group(2))) if match else (None, False)

	def do_GET(self):
		path = urlsplit(self.path).path
		if path == '/health':
			with lock:
				states = [job.state for job in jobs.values()]
			self.reply(200, {'ok': True, 'busy': 'running' in states, 'waiting': states.count('waiting')})
			return
		job, result = self.job(path)
		if not job:
			self.reply(404, {'error': 'not_found'})
			return
		if not result:
			with lock:
				order = [one.id for one in jobs.values() if one.state in ('running', 'waiting')]
				ahead = order.index(job.id) if job.id in order else 0
				body = {**job.told, 'state': job.state, 'ahead': ahead}
			self.reply(200, body)
			return
		if job.state != 'done':
			self.reply(409, {'error': 'not_done'})
			return
		with open(job.path('out.zip'), 'rb') as file:
			self.send_response(200)
			self.send_header('Content-Type', 'application/zip')
			self.send_header('Content-Length', str(os.fstat(file.fileno()).st_size))
			self.end_headers()
			shutil.copyfileobj(file, self.wfile)

	def do_POST(self):
		# Whatever is refused, the body is not read: the connection closes.
		self.close_connection = True
		url = urlsplit(self.path)
		if url.path != '/jobs':
			self.reply(404, {'error': 'not_found'})
			return
		query = parse_qs(url.query)
		try:
			size = int(self.headers.get('Content-Length', ''))
			first, last = (int(query.get(name, [other])[0]) for name, other in (('first', '1'), ('last', '0')))
		except ValueError:
			self.reply(400, {'error': 'invalid_request'})
			return
		if size <= 0 or size > MAX_BYTES:
			self.reply(413, {'error': 'too_big'})
			return
		job = Job(first, last)
		with lock:
			waiting = sum(one.state in ('waiting', 'receiving') for one in jobs.values())
			if waiting >= MAX_WAITING:
				self.reply(503, {'error': 'busy'})
				return
			jobs[job.id] = job
		try:
			os.makedirs(job.dir)
			with open(job.path('in.pdf'), 'wb') as file:
				left = size
				while left > 0:
					chunk = self.rfile.read(min(left, 1 << 16))
					if not chunk:
						raise OSError('interrupted')
					file.write(chunk)
					left -= len(chunk)
			with open(job.path('in.pdf'), 'rb') as file:
				if b'%PDF-' not in file.read(1024):
					forget(job)
					self.reply(400, {'error': 'not_a_pdf'})
					return
		except OSError:
			forget(job)
			self.reply(500, {'error': 'interrupted'})
			return
		with lock:
			job.state = 'waiting'
			lock.notify_all()
		self.reply(201, {'id': job.id})

	def do_DELETE(self):
		job, _ = self.job(urlsplit(self.path).path)
		if job:
			forget(job)
		self.reply(200, {'ok': True})


def main():
	os.makedirs(WORK_DIR, exist_ok=True)
	for name in os.listdir(WORK_DIR):
		shutil.rmtree(os.path.join(WORK_DIR, name), ignore_errors=True)
	# MinerU keeps locks and lists beside its models, which the image has as
	# read-only: it is given a folder of its own that leads to them
	# (base_dir, mineru.yaml).
	if os.path.isdir(MODELS_DIR):
		os.makedirs(os.path.join(WORK_DIR, 'models'))
		for name in os.listdir(MODELS_DIR):
			os.symlink(os.path.join(MODELS_DIR, name), os.path.join(WORK_DIR, 'models', name))
	for task in (work, sweep):
		threading.Thread(target=task, daemon=True).start()
	signal.signal(signal.SIGTERM, lambda *_: os._exit(0))
	server = ThreadingHTTPServer((HOST, PORT), Handler)
	server.daemon_threads = True
	log(f'listening on {HOST}:{server.server_port}; {MAX_PAGES} pages at most')
	server.serve_forever()


if __name__ == '__main__':
	main()
