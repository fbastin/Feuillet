import { fireEvent, render, screen } from '@testing-library/react';

import i18next from '@/i18n';
import GuideButton, { GuideTextLink } from '@/components/common/GuideButton';
import Modal from '@/components/common/Modal';

// « ? » opens Feuillet's guide (src/guide.ts), in the interface's language,
// light or dark as Feuillet is.
describe('GuideButton', () => {
	let open: jest.SpyInstance;

	beforeEach(() => {
		open = jest.spyOn(window, 'open').mockImplementation(() => null);
		localStorage.removeItem('feuillet-guide-mode');
	});

	afterEach(async () => {
		open.mockRestore();
		document.documentElement.removeAttribute('data-theme-mode');
		await i18next.changeLanguage('en');
	});

	it("opens a dialog's page of the guide from its title", () => {
		render(
			<Modal isOpen onClose={() => {}} title='Share Project' help='share'>
				<p>Body</p>
			</Modal>,
		);
		fireEvent.click(screen.getByRole('button', { name: 'Help in the guide' }));
		expect(open).toHaveBeenCalledWith(
			'/texlyre/guide/en/collaborating.html#sharing-a-project',
			'_blank',
			'noopener',
		);
	});

	it('has no « ? » in a dialog without a page', () => {
		render(
			<Modal isOpen onClose={() => {}} title='Other'>
				<p>Body</p>
			</Modal>,
		);
		expect(document.querySelector('[data-role="guide"]')).toBeNull();
	});

	it('opens the guide in French for a French interface, dark as Feuillet', async () => {
		await i18next.changeLanguage('fr');
		document.documentElement.setAttribute('data-theme-mode', 'dark');
		render(<GuideButton topic='home' variant='header' />);
		const button = screen.getByRole('button', { name: 'Guide' });
		expect(button.className).toContain('header-help-button');
		fireEvent.click(button);
		expect(open).toHaveBeenCalledWith(
			'/texlyre/guide/fr/index.html',
			'_blank',
			'noopener',
		);
		expect(localStorage.getItem('feuillet-guide-mode')).toBe('dark');
	});

	it('links to a section from a text', () => {
		render(<GuideTextLink topic='offline' />);
		const link = screen.getByRole('link', { name: 'More in the guide' });
		expect(link.getAttribute('href')).toBe(
			'/texlyre/guide/en/getting-started.html#offline',
		);
		expect(link.getAttribute('target')).toBe('_blank');
	});
});
