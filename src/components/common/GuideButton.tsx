// src/components/common/GuideButton.tsx
// « ? »: Feuillet's guide on a topic, in a new tab (src/guide.ts). In the
// header, a button as its neighbours; in a dialog or a panel, a small icon
// next to its title's other actions; in a text, a link (GuideTextLink).
import type React from 'react';

import { type GuideTopic, guideUrl, rememberGuideMode } from '@/guide';
import i18next, { t } from '@/i18n';
import { HelpIcon } from './Icons';

interface GuideButtonProps {
	topic: GuideTopic;
	variant?: 'header' | 'icon';
	className?: string;
}

export const openGuide = (topic: GuideTopic): void => {
	rememberGuideMode();
	window.open(guideUrl(topic, i18next.language), '_blank', 'noopener');
};

const GuideButton: React.FC<GuideButtonProps> = ({
	topic,
	variant = 'icon',
	className = '',
}) => {
	const label = topic === 'home' ? t('Guide') : t('Help in the guide');
	return (
		<button
			type='button'
			className={
				variant === 'header'
					? `button header-help-button ${className}`
					: `ui-icon-button ${className}`
			}
			data-variant={variant === 'icon' ? 'subtle' : undefined}
			data-role='guide'
			data-topic={topic}
			title={label}
			aria-label={label}
			onClick={() => openGuide(topic)}
		>
			<HelpIcon />
		</button>
	);
};

/** The same, as a link in a text: « More in the guide ». */
export const GuideTextLink: React.FC<{ topic: GuideTopic }> = ({ topic }) => (
	<a
		href={guideUrl(topic, i18next.language)}
		target='_blank'
		rel='noopener'
		data-role='guide'
		data-topic={topic}
		onClick={rememberGuideMode}
	>
		{t('More in the guide')}
	</a>
);

export default GuideButton;
