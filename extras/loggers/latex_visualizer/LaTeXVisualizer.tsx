// extras/loggers/latex_visualizer/LaTeXVisualizer.tsx
import type React from 'react';
import { useEffect, useMemo, useState } from 'react';

import { t } from '@/i18n';
import { AssistantIcon } from '@/components/common/Icons';
import { PluginHeader } from '@/components/common/PluginHeader';
import type { LoggerProps } from '@/plugins/PluginInterface';
import { askClaude } from '@/utils/askClaude';
import { engineSwitch } from '@/utils/engineSwitch';
import { ENGINE_LABELS, engineNeededByLog } from '@/utils/latexEngine';
import { formatFileSize } from '@/utils/fileUtils';
import { PLUGIN_NAME, PLUGIN_VERSION } from './LaTeXVisualizerPlugin';
import { type ParsedError, parseLatexLog } from './parser';
import '../shared/styles.css';

const LaTeXVisualizer: React.FC<LoggerProps> = ({ log, onLineClick }) => {
	const [parsedErrors, setParsedErrors] = useState<ParsedError[]>([]);
	const [filter, setFilter] = useState<'all' | 'error' | 'warning'>('all');

	useEffect(() => {
		if (!log) {
			setParsedErrors([]);
			return;
		}

		const errors = parseLatexLog(log);
		setParsedErrors(errors);
	}, [log]);

	// pdfLaTeX stopped at a package that needs XeTeX or LuaTeX.
	const neededEngine = useMemo(() => engineNeededByLog(log), [log]);
	const switchEngine = neededEngine ? engineSwitch() : null;

	const filteredErrors = parsedErrors.filter((error) => {
		if (filter === 'all') return true;
		return error.type === filter;
	});

	const handleFilterClick = (type: 'error' | 'warning') => {
		setFilter((current) => (current === type ? 'all' : type));
	};

	const handleErrorClick = (error: ParsedError) => {
		if (error.line && onLineClick) {
			onLineClick(error.line, error.file);
		}
	};

	// As Overleaf's Error Assist: Claude reads the file through the Feuillet
	// connector and proposes its fix as suggestions.
	const askClaudeToFix = (error: ParsedError) => {
		const message = (error.fullMessage || error.message).trim();
		askClaude({
			// Its place in the project, when the log says (not TeX's own files).
			path: error.path ? `/${error.path}` : undefined,
			line: error.line,
			selection: error.lineContent,
			request: t('Fix this compile error: {message}', {
				message: message.length > 600 ? `${message.slice(0, 600)}…` : message,
			}),
		});
	};

	const getErrorTypeIcon = (type: string) => {
		switch (type) {
			case 'error':
				return '❌';
			case 'warning':
				return '⚠️';
			case 'info':
				return 'ℹ️';
			default:
				return '•';
		}
	};

	const tooltipInfo = [
		t('Total errors: {count}', {
			count: parsedErrors.filter((e) => e.type === 'error').length,
		}),
		t('Total warnings: {count}', {
			count: parsedErrors.filter((e) => e.type === 'warning').length,
		}),
		t('Log size: {size}', { size: log ? formatFileSize(log.length) : 'Empty' }),
		t('Click error items to navigate to line'),
	];

	const headerControls = (
		<div className='log-filter-stats'>
			<span
				className={`log-filter-count ${filter === 'error' ? 'active' : ''}`}
				data-kind='error'
				onClick={() => handleFilterClick('error')}
				title={t('Click to filter errors')}
			>
				{getErrorTypeIcon('error')}{' '}
				{parsedErrors.filter((e) => e.type === 'error').length}
			</span>
			<span
				className={`log-filter-count ${filter === 'warning' ? 'active' : ''}`}
				data-kind='warning'
				onClick={() => handleFilterClick('warning')}
				title={t('Click to filter warnings')}
			>
				{getErrorTypeIcon('warning')}{' '}
				{parsedErrors.filter((e) => e.type === 'warning').length}
			</span>
		</div>
	);

	return (
		<div className='log-visualizer'>
			<PluginHeader
				fileName={t('{typesetter} Log', { typesetter: t('LaTeX') })}
				filePath={t('{typesetter} Compilation Output', {
					typesetter: t('LaTeX'),
				})}
				pluginName={PLUGIN_NAME}
				pluginVersion={PLUGIN_VERSION}
				tooltipInfo={tooltipInfo}
				controls={headerControls}
			/>

			<div className='log-visualizer-content'>
				{neededEngine && (
					<div
						className='ui-message'
						data-tone='warning'
						data-role='log-engine'
					>
						{t(
							'This document needs {engine}: pdfLaTeX cannot compile some of its packages.',
							{ engine: ENGINE_LABELS[neededEngine] },
						)}{' '}
						{switchEngine ? (
							<button
								type='button'
								className='button secondary'
								data-action='use-engine'
								onClick={() => switchEngine(neededEngine)}
							>
								{t('Compile with {engine}', {
									engine: ENGINE_LABELS[neededEngine],
								})}
							</button>
						) : (
							t('Choose it as the compiler in the compile options.')
						)}
					</div>
				)}
				{filteredErrors.length === 0 ? (
					<div className='log-empty-state'>
						<div className='log-empty-icon'>✓</div>
						<div className='log-empty-title'>
							{parsedErrors.length === 0
								? t('No errors or warnings found.')
								: t('No {filter} found.', { filter })}
						</div>
						<div className='log-empty-subtitle'>
							{parsedErrors.length === 0
								? t('Compilation appears successful!')
								: t('Showing {filter} items only.', { filter })}
						</div>
					</div>
				) : (
					<ul className='log-diagnostic-list ui-list' data-gap='md'>
						{filteredErrors.map((error, index) => (
							<li
								key={index}
								className={`log-diagnostic-item ${error.type} ${error.line ? 'clickable' : ''}`}
								onClick={() => handleErrorClick(error)}
								title={
									error.line
										? t('Click to go to line {errorLine}', {
												errorLine: error.line,
											})
										: undefined
								}
							>
								<div className='log-diagnostic-header'>
									<span className='log-diagnostic-type-badge'>
										<span className='log-diagnostic-icon'>
											{getErrorTypeIcon(error.type)}
										</span>
										<span>{t(error.type)}</span>
									</span>
									<div className='log-diagnostic-location'>
										{error.file && (
											<span
												className='log-diagnostic-file'
												title={t('File: {errorFile}', {
													errorFile: error.file,
												})}
											>
												{t('\uD83D\uDCC4')}

												{error.file}
											</span>
										)}
										{error.line && (
											<button
												type='button'
												className='button secondary'
												onClick={(event) => {
													event.stopPropagation();
													handleErrorClick(error);
												}}
												title={t('Go to line {line}', { line: error.line })}
											>
												{t('Line {line}', { line: error.line })}
											</button>
										)}
										{error.type === 'error' && (
											<button
												type='button'
												className='button secondary'
												data-action='ask-claude-error'
												onClick={(event) => {
													event.stopPropagation();
													askClaudeToFix(error);
												}}
												title={t('Ask Claude to fix this error')}
											>
												<AssistantIcon />
												{t('Ask Claude')}
											</button>
										)}
									</div>
								</div>
								<div className='log-diagnostic-message'>
									{error.fullMessage || error.message}
								</div>
								{error.hint && (
									<p className='log-diagnostic-hint' data-role='log-hint'>
										{error.hint}
									</p>
								)}
								{error.lineContent && (
									<pre className='ui-code-block' data-wrap='true'>
										{error.lineContent}
									</pre>
								)}
							</li>
						))}
					</ul>
				)}
			</div>
		</div>
	);
};

export default LaTeXVisualizer;
