// scripts/guide/guide.js
// The pages of Feuillet's guide (scripts/guideBuild.ts): light or dark as
// Feuillet was when it opened the guide (src/guide.ts), the contents that
// open from the menu on small screens and follow the section being read,
// and the search, through what assets/guide-search-<language>-<hash>.js
// holds. Run in the <head> of each page.
(() => {
	const root = document.documentElement;
	try {
		const mode = localStorage.getItem('feuillet-guide-mode');
		if (mode === 'dark' || mode === 'light') {
			root.setAttribute('data-mode', mode);
		}
	} catch {
		// No storage: as the system is.
	}

	// guide/index.html: the reader's language, or the choice of both.
	const choose = () => {
		const offered = (root.getAttribute('data-guide-choose') || '').split(' ');
		const wanted = navigator.languages || [navigator.language || ''];
		for (const language of wanted) {
			const code = String(language).toLowerCase().split('-')[0];
			if (offered.includes(code)) {
				location.replace(`${code}/index.html${location.hash}`);
				return;
			}
		}
	};

	const menu = () => {
		const button = document.querySelector('.guide-menu');
		const nav = document.getElementById('guide-nav');
		if (!button || !nav) return;
		const set = (open) => {
			document.body.setAttribute('data-menu', open ? 'open' : 'closed');
			button.setAttribute('aria-expanded', open ? 'true' : 'false');
		};
		const isOpen = () => document.body.getAttribute('data-menu') === 'open';
		button.addEventListener('click', () => set(!isOpen()));
		nav.addEventListener('click', (event) => {
			if (event.target.closest('a')) set(false);
		});
		document.addEventListener('keydown', (event) => {
			if (event.key === 'Escape') set(false);
		});
		document.addEventListener('click', (event) => {
			if (
				isOpen() &&
				!nav.contains(event.target) &&
				!button.contains(event.target)
			) {
				set(false);
			}
		});
		// The page being read, in view in the contents (the nav is
		// positioned, so its links' offsetTop count from it).
		const current = nav.querySelector('[aria-current="page"]');
		if (current && current.offsetTop > nav.clientHeight / 2) {
			nav.scrollTop = current.offsetTop - nav.clientHeight / 4;
		}
	};

	// The section being read, marked in the contents.
	const follow = () => {
		const byId = new Map();
		for (const link of document.querySelectorAll('.guide-toc a')) {
			byId.set(decodeURIComponent(link.hash.slice(1)), link);
		}
		if (!byId.size) return;
		const headings = [
			...document.querySelectorAll('.guide-text h2[id], .guide-text h3[id]'),
		].filter((heading) => byId.has(heading.id));
		let marked = null;
		let waiting = false;
		const update = () => {
			waiting = false;
			const top =
				Number.parseFloat(getComputedStyle(root).scrollPaddingTop) || 80;
			let at = null;
			for (const heading of headings) {
				if (heading.getBoundingClientRect().top - top > 8) break;
				at = heading;
			}
			const link = at ? byId.get(at.id) : null;
			if (link === marked) return;
			marked?.removeAttribute('aria-current');
			link?.setAttribute('aria-current', 'location');
			marked = link;
		};
		window.addEventListener(
			'scroll',
			() => {
				if (waiting) return;
				waiting = true;
				requestAnimationFrame(update);
			},
			{ passive: true },
		);
		update();
	};

	// Text without accents or capitals, letter for letter.
	const plain = (text) => {
		let out = '';
		for (const letter of text) {
			const simple = letter.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
			out += simple.length === letter.length ? simple : letter;
		}
		return out;
	};

	const search = () => {
		const box = document.querySelector('.guide-search');
		if (!box) return;
		const input = box.querySelector('input');
		const list = box.querySelector('.guide-results');
		const language = box.getAttribute('data-language');
		let entries = null;
		let loading = false;
		let active = -1;

		const load = (then) => {
			if (entries) {
				then();
				return;
			}
			if (loading) return;
			loading = true;
			const script = document.createElement('script');
			script.src = box.getAttribute('data-index');
			script.onload = () => {
				const all = window.feuilletGuideSearch?.[language] || [];
				entries = all.map(([href, page, section, text]) => ({
					href,
					page,
					section,
					text,
					plainSection: plain(section),
					plainPage: plain(page),
					plainText: plain(text),
				}));
				then();
			};
			document.head.appendChild(script);
		};

		const close = () => {
			list.hidden = true;
			input.setAttribute('aria-expanded', 'false');
			input.removeAttribute('aria-activedescendant');
			active = -1;
		};

		// A piece of the text around the first word found, words marked.
		const excerpt = (entry, words) => {
			const span = document.createElement('span');
			span.className = 'guide-result-text';
			let at = -1;
			for (const word of words) {
				at = entry.plainText.indexOf(word);
				if (at >= 0) break;
			}
			if (at < 0) {
				span.textContent =
					entry.text.length > 180 ? `${entry.text.slice(0, 180)}…` : entry.text;
				return span;
			}
			const start = Math.max(0, at - 60);
			const end = Math.min(entry.text.length, start + 180);
			const text = entry.text.slice(start, end);
			const lower = entry.plainText.slice(start, end);
			const marks = [];
			for (const word of words) {
				let from = lower.indexOf(word);
				while (from >= 0) {
					marks.push([from, from + word.length]);
					from = lower.indexOf(word, from + word.length);
				}
			}
			marks.sort((a, b) => a[0] - b[0]);
			if (start > 0) span.append('…');
			let position = 0;
			for (const [from, to] of marks) {
				if (from < position) continue;
				const mark = document.createElement('mark');
				mark.textContent = text.slice(from, to);
				span.append(text.slice(position, from), mark);
				position = to;
			}
			span.append(text.slice(position));
			if (end < entry.text.length) span.append('…');
			return span;
		};

		const show = () => {
			const words = plain(input.value.trim())
				.split(/\s+/)
				.filter((word) => word.length > 0);
			if (!words.length) {
				close();
				return;
			}
			const found = [];
			entries.forEach((entry, order) => {
				let score = 0;
				for (const word of words) {
					const inSection = entry.plainSection.includes(word);
					const inPage = entry.plainPage.includes(word);
					if (!inSection && !inPage && !entry.plainText.includes(word)) return;
					score += inSection ? 10 : inPage ? 3 : 1;
				}
				found.push({ entry, score, order });
			});
			found.sort((a, b) => b.score - a.score || a.order - b.order);
			list.textContent = '';
			active = -1;
			if (!found.length) {
				const empty = document.createElement('li');
				empty.className = 'guide-result-empty';
				empty.textContent = box.getAttribute('data-empty');
				list.append(empty);
			}
			found.slice(0, 20).forEach(({ entry }, index) => {
				const item = document.createElement('li');
				item.id = `guide-result-${index}`;
				item.setAttribute('role', 'option');
				item.setAttribute('aria-selected', 'false');
				const link = document.createElement('a');
				link.href = entry.href;
				const title = document.createElement('strong');
				title.textContent = entry.section;
				link.append(title);
				if (entry.section !== entry.page) {
					const page = document.createElement('span');
					page.className = 'guide-result-page';
					page.textContent = entry.page;
					link.append(page);
				}
				link.append(excerpt(entry, words));
				item.append(link);
				list.append(item);
			});
			list.hidden = false;
			input.setAttribute('aria-expanded', 'true');
		};

		const select = (index) => {
			const items = list.querySelectorAll('[role="option"]');
			if (!items.length) return;
			items[active]?.setAttribute('aria-selected', 'false');
			active = (index + items.length) % items.length;
			items[active].setAttribute('aria-selected', 'true');
			input.setAttribute('aria-activedescendant', items[active].id);
			items[active].scrollIntoView({ block: 'nearest' });
		};

		input.addEventListener('focus', () => {
			load(() => {
				if (input.value.trim()) show();
			});
		});
		input.addEventListener('input', () => load(show));
		input.addEventListener('keydown', (event) => {
			if (event.key === 'ArrowDown') {
				event.preventDefault();
				select(active + 1);
			} else if (event.key === 'ArrowUp') {
				event.preventDefault();
				select(active - 1);
			} else if (event.key === 'Enter') {
				const links = list.querySelectorAll('[role="option"] a');
				const chosen = links[active >= 0 ? active : 0];
				if (chosen) {
					event.preventDefault();
					close();
					location.href = chosen.href;
				}
			} else if (event.key === 'Escape') {
				if (!list.hidden) {
					event.stopPropagation();
					close();
				} else {
					input.value = '';
				}
			}
		});
		list.addEventListener('click', (event) => {
			if (event.target.closest('a')) close();
		});
		document.addEventListener('click', (event) => {
			if (!box.contains(event.target)) close();
		});
		// « / » goes to the search, as on many sites.
		document.addEventListener('keydown', (event) => {
			const target = event.target;
			if (
				event.key === '/' &&
				!event.ctrlKey &&
				!event.metaKey &&
				!event.altKey &&
				!target?.isContentEditable &&
				!/^(INPUT|TEXTAREA|SELECT)$/.test(target?.tagName ?? '')
			) {
				event.preventDefault();
				input.focus();
			}
		});
	};

	// The films (scripts/guideBuild.ts) play by themselves while in view,
	// as a moving picture would, unless the system asks for less motion
	// or the reader stopped one.
	const films = () => {
		const all = document.querySelectorAll('video.guide-film');
		if (all.length === 0 || !('IntersectionObserver' in window)) return;
		const still = window.matchMedia('(prefers-reduced-motion: reduce)');
		const leaving = new WeakSet();
		const stopped = new WeakSet();
		const observer = new IntersectionObserver(
			(entries) => {
				for (const { target: film, isIntersecting } of entries) {
					if (isIntersecting) {
						if (!still.matches && !stopped.has(film)) {
							film.play().catch(() => {});
						}
					} else if (!film.paused) {
						leaving.add(film);
						film.pause();
					}
				}
			},
			{ threshold: 0.6 },
		);
		for (const film of all) {
			film.addEventListener('pause', () => {
				if (leaving.has(film)) leaving.delete(film);
				else stopped.add(film);
			});
			film.addEventListener('play', () => stopped.delete(film));
			observer.observe(film);
		}
	};

	if (root.hasAttribute('data-guide-choose')) {
		choose();
		return;
	}
	document.addEventListener('DOMContentLoaded', () => {
		menu();
		follow();
		search();
		films();
	});
})();
