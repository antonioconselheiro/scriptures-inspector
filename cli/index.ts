import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { access, chmod, mkdir, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import stringWidth from 'string-width';
import { BookMetadataTarget } from '@domain/book-metadata-target-model';
import { BookTranslationTarget } from '@domain/book-translation-target-model';
import { Codex } from '@domain/codex-model';
import { InterlinearTarget } from '@domain/interlinear-target-model';
import { LanguageUnionType } from '@domain/language-union-type';
import { languageList } from '@domain/language-list';
import { MorphemeType } from '@domain/morpheme-type';
import { Project } from '@domain/project-model';
import { ProjectStructureMetadata } from '@domain/project-structure-metadata-model';
import { SourceBook } from '@domain/source-book-model';
import { getProjectLanguageFn } from '@shared/language-metadata/get-project-language-fn';
import { getSourcePathFn } from '@shared/project/get-source-path-fn';
import { getBookTargetAssociationsFn, getBookTargetsFn } from '@shared/project/get-book-targets-fn';
import { normalizeDistinctPatterns } from '@shared/project/normalize-distinct-patterns';
import { SystemService } from '@shared/system/system-service';
import { PatternsService } from '../src/app/pages/translator/patterns-service';
import { cleanUnusedLexical } from '../src/app/pages/translator/translation-editor/shared/project/clean-unused-lexical';
import { ProjectCustomTranslationService } from '../src/app/pages/translator/translation-editor/shared/project/project-custom-translation-service';
import { ProjectDataService } from '../src/app/pages/translator/translation-editor/shared/project/project-data-service';
import { ProjectMetadataService } from '../src/app/pages/translator/translation-editor/shared/project/project-metadata-service';
import { ProjectInterlinearService } from '../src/app/pages/translator/translation-editor/shared/project/project-interlinear-service';
import { metadataVerseMatches } from '../src/app/pages/translator/translation-editor/shared/project/metadata-verse-matches';
import { PendingLexicalService } from '../src/app/pages/translator/translation-editor/shared/project/pending-lexical-service';
import { removeLexical } from '../src/app/pages/translator/translation-editor/shared/project/remove-lexical';
import { importBookMetadata, importBookVariations } from '../src/app/pages/translator/translation-editor/shared/project/import-book-config';
import { addVariationSuggestion, composeVariationPieces, removeTranslationVariation, VariationCompositionMode, VariationSelection } from '../src/app/pages/translator/translation-editor/shared/project/translation-variations';
import { getPresentationColor, getSerializedSegmentIndex } from '../src/app/pages/translator/translation-editor/shared/scripture-presentation-core';
import { SegmentationChanges } from '../src/app/pages/translator/translation-editor/shared/segmentation-changes';
import { parsePassage, passageIncludes, validatePassage } from '../src/app/pages/translator/holy-viewer/passage-reference';
import { HolyViewerUnderline, isHolyViewerUnderline, underlinePieces } from '../src/app/pages/translator/holy-viewer/holy-viewer-underlines';

type Kind = 'metadata' | 'interlinear' | 'translation';
type Structure = ProjectStructureMetadata & { interlinearTarget?: string };
type Options = Record<string, string>;
type TranslationLine = { id: string; name: string; pieces: Array<{ text: string; color: number; wordOfGod?: boolean; underlined?: boolean; associations?: string[] }> };

const dataService = new ProjectDataService();
const systemService = new SystemService();
const segmentationChanges = new SegmentationChanges();
const metadataService = new ProjectMetadataService(dataService, systemService, segmentationChanges);
const pendingLexicalService = new PendingLexicalService(dataService, metadataService);
const translationService = new ProjectCustomTranslationService(dataService, systemService);
const interlinearService = new ProjectInterlinearService(dataService, systemService);
const patternService = new PatternsService(segmentationChanges);

function parseArgs(args: string[]): { command: string; options: Options; positional: string[] } {
  const command = args.shift() ?? 'help';
  const options: Options = {};
  const positional: string[] = [];
  const allowed = new Set(['project', 'target', 'book', 'chapter', 'verse', 'passage', 'viewer-config', 'segment', 'variations', 'segments', 'origin', 'span', 'size', 'scripture', 'variation', 'mode', 'variation-mode', 'scope', 'from-book', 'override', 'include-variations']);
  while (args.length) {
    const arg = args.shift()!;
    if (!arg.startsWith('--')) {
      positional.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (!allowed.has(key) || key in options) throw new Error(`Unknown or repeated option: ${arg}`);
    const value = args.shift();
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${arg}`);
    options[key] = value;
  }
  return { command, options, positional };
}

function required(options: Options, name: string): string {
  const value = options[name];
  if (!value) throw new Error(`Missing --${name}`);
  return value;
}

function identifier(value: string, label: string): string {
  if (!/^[\p{L}\p{N}_.-]+$/u.test(value) || value === '.' || value === '..') {
    throw new Error(`Invalid ${label}: ${value}`);
  }
  return value;
}

function numberOption(options: Options, name: string): number {
  const text = required(options, name);
  if (!/^[1-9]\d*$/.test(text) || !Number.isSafeInteger(Number(text))) throw new Error(`Invalid --${name}: ${text}`);
  return Number(text);
}

function indexOption(options: Options, name: string): number {
  const text = required(options, name);
  if (!/^(0|[1-9]\d*)$/.test(text) || !Number.isSafeInteger(Number(text))) throw new Error(`Invalid --${name}: ${text}`);
  return Number(text);
}

async function json<T>(file: string): Promise<T> {
  let text: string;
  if (/^https?:\/\//i.test(file)) {
    const response = await fetch(file);
    if (!response.ok) throw new Error(`Cannot read ${file}: HTTP ${response.status}`);
    text = await response.text();
  } else {
    text = await readFile(file, 'utf8');
  }
  try {
    return JSON.parse(text) as T;
  } catch (error) {
    throw new Error(`Invalid JSON in ${file}: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function loadTarget<T>(file: string, empty: () => T): Promise<T> {
  try {
    return await json<T>(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return empty();
    throw error;
  }
}

async function save(file: string, value: unknown): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  let mode = 0o666;
  let existing = false;
  try {
    mode = (await stat(file)).mode & 0o777;
    existing = true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  try {
    await writeFile(temp, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode });
    if (existing) await chmod(temp, mode);
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

function structures(project: Project): Structure[] {
  const result: Structure[] = [];
  const walk = (items: Structure[]): void => {
    for (const item of items) {
      result.push(item);
      if (item.interlinear) walk(item.interlinear);
    }
  };
  walk(project.structures);
  return result;
}

function structurePath(project: Project, target: string, origin?: string): Structure[] {
  const paths: Structure[][] = [];
  const walk = (items: Structure[], parents: Structure[]): void => {
    for (const item of items) {
      const current = [...parents, item];
      if (item.customTranslationTarget === target && (!origin || parents.at(-1)?.source === origin)) paths.push(current);
      if (item.interlinear) walk(item.interlinear, current);
    }
  };
  walk(project.structures, []);
  if (paths.length !== 1) throw new Error(`Cannot determine unique structure for translation target: ${target}; specify --origin when it has multiple parents`);
  return paths[0];
}

function targetProperty(kind: Kind): 'metadataTarget' | 'interlinearTarget' | 'customTranslationTarget' {
  return kind === 'metadata' ? 'metadataTarget' : kind === 'translation' ? 'customTranslationTarget' : 'interlinearTarget';
}

function resolveTarget(project: Project, value: string, kind: Kind): { target: string; source: string } {
  const prop = targetProperty(kind);
  const matches = structures(project).filter(item => item[prop] === value || (kind !== 'interlinear' && item.source === value && item[prop]));
  const pairs = [...new Map(matches.map(item => [`${item[prop]}\0${item.source}`, { target: item[prop]!, source: item.source }])).values()];
  if (pairs.length !== 1) throw new Error(pairs.length ? `Ambiguous ${kind} target: ${value}; use the target name` : `Unknown ${kind} target: ${value}`);
  identifier(pairs[0].target, 'target');
  return pairs[0];
}

function sourcePath(project: Project, source: string, name: string): string {
  if (source.startsWith('@')) {
    if (!/^@[\w.-]+\/[\w.-]+$/.test(source)) throw new Error(`Invalid source: ${source}`);
    const alias = source.slice(1).split('/')[0];
    if (!project.repositories?.[alias]) throw new Error(`Unknown repository: ${alias}`);
  } else {
    identifier(source, 'source');
  }
  const result = getSourcePathFn(project, source, name);
  if (!result) throw new Error(`Cannot resolve source: ${source}`);
  return result;
}

async function sourceData(project: Project, source: string, book: string): Promise<{ sourceBook: SourceBook; language: ReturnType<typeof getProjectLanguageFn> }> {
  const codex = await json<{ language: string }>(sourcePath(project, source, '_.codex'));
  if (!languageList.some(language => language === codex.language)) throw new Error(`Unsupported source language: ${codex.language}`);
  return {
    sourceBook: await json<SourceBook>(sourcePath(project, source, `${book}.json`)),
    language: getProjectLanguageFn(project, codex.language as LanguageUnionType)
  };
}

function findSourceVerse(source: SourceBook, chapter: number, verse: number): { chapterIndex: number; verseIndex: number; text: string } {
  const chapterIndex = source.chapters.findIndex(item => item?.chapter === chapter);
  const verseIndex = source.chapters[chapterIndex]?.verses.findIndex(item => item?.verse === verse) ?? -1;
  if (chapterIndex < 0 || verseIndex < 0) throw new Error(`Source verse not found: ${chapter}:${verse}`);
  return { chapterIndex, verseIndex, text: source.chapters[chapterIndex].verses[verseIndex].text };
}

function ids(options: Options): string[] {
  const values = required(options, 'variations').split(',');
  if (values.some(value => !value) || new Set(values).size !== values.length) throw new Error('Invalid --variations list');
  return values;
}

function selectedTranslationVariations(options: Options): VariationSelection[] {
  const defaultMode = options['variation-mode'] ?? 'overwrite';
  if (defaultMode !== 'overwrite' && defaultMode !== 'merge') {
    throw new Error(`Invalid --variation-mode: ${defaultMode}; use overwrite or merge`);
  }
  if (!options['variations']) return [];
  const selected = options['variations'].split(',').map(value => {
    const parts = value.split(':');
    if (parts.length > 2 || !parts[0] || (parts.length === 2 && parts[1] !== 'overwrite' && parts[1] !== 'merge')) {
      throw new Error(`Invalid --variations entry: ${value}; use ID, ID:overwrite or ID:merge`);
    }
    const mode: VariationCompositionMode = parts[1] === 'merge' ? 'merge'
      : parts[1] === 'overwrite' ? 'overwrite' : defaultMode;
    return { id: parts[0], mode };
  });
  if (new Set(selected.map(item => item.id)).size !== selected.length) {
    throw new Error('Duplicate variation ID in --variations list');
  }
  return selected;
}

function expectPositionals(values: string[], count: number): void {
  if (values.length !== count) throw new Error(`Expected ${count} positional argument(s), got ${values.length}`);
}

function morpheme(value: string): MorphemeType {
  if (value !== 'root' && value !== 'prefix' && value !== 'suffix') throw new Error(`Invalid lexical type: ${value}`);
  return value;
}

function patternType(value: string): 'prefix' | 'suffix' | 'lexeme' {
  if (value !== 'prefix' && value !== 'suffix' && value !== 'lexeme') throw new Error(`Invalid pattern type: ${value}`);
  return value;
}

function distinctPatternType(value: string): 'prefix' | 'suffix' {
  if (value !== 'prefix' && value !== 'suffix') throw new Error(`Invalid distinct pattern type: ${value}`);
  return value;
}

function output(value: unknown): void {
  console.log(JSON.stringify(value, null, 2));
}

function printTranslationLines(lines: TranslationLine[], mode: string): void {
  const colors = ['211;1;1', '236;106;0', '206;203;0', '77;187;5', '1;146;165', '59;0;168', '206;1;179'];
  for (const line of lines) {
    const text = line.pieces.map(piece => {
      const rgb = mode === 'wordOfGod' ? (piece.wordOfGod ? '255;0;0' : '')
        : (piece.color ? colors[piece.color - 1] : '');
      const underline = piece.underlined ? '\x1b[4m' : '';
      if (!rgb || process.env['NO_COLOR']) return underline ? `${underline}${piece.text}\x1b[24m` : piece.text;
      const content = mode === 'wordOfGod' ? piece.text.replace(/ +$/, '') : piece.text;
      return content ? `${underline}\x1b[38;2;${rgb}m${content}\x1b[0m${underline}${piece.text.slice(content.length)}${underline ? '\x1b[24m' : ''}` : `${underline}${piece.text}${underline ? '\x1b[24m' : ''}`;
    }).join('');
    console.log(`${line.name}: ${text}`);
  }
}

function outputList(value: unknown, headers: string[], rows: Array<Array<string | number>>): void {
  if (!process.stdout.isTTY) {
    output(value);
    return;
  }
  const cells = rows.map(row => row.map(cell => String(cell).replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ')));
  const widths = headers.map((header, i) => cells.reduce((width, row) => Math.max(width, stringWidth(row[i] ?? '')), stringWidth(header)));
  const line = (row: string[]): string => row.map((cell, i) =>
    cell + ' '.repeat(widths[i] - stringWidth(cell))
  ).join('  ').trimEnd();
  console.log(line(headers));
  console.log(widths.map(width => '-'.repeat(width)).join('  '));
  for (const row of cells) console.log(line(row));
}

async function main(): Promise<void> {
  const { command, options, positional } = parseArgs(process.argv.slice(2));
  const commandOptions: Record<string, string[]> = {
    open: [], 'list-books': [], 'list-sources': [], 'list-targets': [],
    'read-metadata': ['target', 'book', 'chapter', 'verse'],
    'read-interlinear': ['target', 'book', 'chapter', 'verse'],
    'import-book-config': ['target', 'book', 'from-book', 'override', 'include-variations'],
    'list-variations': ['target', 'book'], 'add-variations': ['target', 'book'],
    'remove-variations': ['target', 'book', 'variations'],
    'read-translation': ['target', 'book', 'chapter', 'verse', 'passage', 'viewer-config', 'variations', 'origin', 'mode', 'variation-mode'],
    'list-patterns': ['target', 'book'], 'set-pattern': ['target', 'book'],
    'remove-pattern': ['target', 'book'], 'set-distinct-pattern': ['target', 'book', 'scope'],
    'remove-distinct-pattern': ['target', 'book', 'scope'], 'list-lexicals': ['target', 'book'],
    'get-lexical': ['target', 'book'], 'set-lexical': ['target', 'book'],
    'remove-lexical': ['target', 'book'], 'clean-unused-lexical': ['target', 'book'],
    'read-lexical': ['target', 'book', 'chapter', 'verse'],
    'list-pending-lexicals': ['target', 'book', 'chapter'],
    'count-pending-lexicals': ['target', 'book'],
    'next-pending-lexical': ['target', 'book', 'chapter', 'verse', 'segment'],
    'previous-pending-lexical': ['target', 'book', 'chapter', 'verse', 'segment'],
    'set-word-of-god': ['target', 'book', 'chapter', 'verse', 'segments'],
    'remove-word-of-god': ['target', 'book', 'chapter', 'verse', 'segments'],
    'clean-word-of-god': ['target', 'book', 'chapter', 'verse'],
    'clean-verse-lexical': ['target', 'book', 'chapter', 'verse'],
    'clean-interlinear': ['target', 'book', 'chapter', 'verse', 'origin'],
    'clean-translation': ['target', 'book', 'chapter', 'verse'],
    'clean-translation-interlinear': ['target', 'book', 'chapter', 'verse'],
    'clean-translation-variation': ['target', 'book', 'chapter', 'verse', 'variations']
  };
  const verseOptions = ['target', 'book', 'chapter', 'verse'];
  Object.assign(commandOptions, {
    'derivate-translation-from-lexical': verseOptions,
    'set-translation': verseOptions,
    'list-scriptures': verseOptions,
    'list-translation-spans': verseOptions,
    'read-all-translations': [...verseOptions, 'origin', 'mode', 'viewer-config'],
    'list-variation-suggestions': [...verseOptions, 'span', 'variation'],
    'list-registered-variation-suggestions': ['target', 'book', 'variation'],
    'add-variation-suggestion': ['target', 'book', 'variation'],
    'remove-variation-suggestion': ['target', 'book', 'variation'],
    'set-translation-size': [...verseOptions, 'span', 'size'],
    'remove-translation-span': [...verseOptions, 'span'],
    'set-translation-scripture': [...verseOptions, 'span', 'scripture'],
    'set-translation-word-of-god': [...verseOptions, 'span'],
    'remove-translation-word-of-god': [...verseOptions, 'span'],
    'set-variation-value': [...verseOptions, 'span', 'variation'],
    'remove-variation-value': [...verseOptions, 'span', 'variation'],
    'rename-variation': ['target', 'book', 'variation']
  });
  if (command === 'help' || command === '--help') {
    if (positional.length > 1 || Object.keys(options).length) throw new Error('Usage: si help [command]');
    const descriptions: Record<string, string> = {
      open: 'Open a project in the graphical application.',
      'list-books': 'List project book keys and names.', 'list-sources': 'List project sources.',
      'list-targets': 'List targets by type.', 'read-metadata': 'Read verse metadata.',
      'read-interlinear': 'Read verse interlinear mappings.', 'list-variations': 'List variation IDs and names.',
      'import-book-config': 'Import patterns and lexicals, optionally merging variations and suggestions, from another book.',
      'add-variations': 'Create a variation: <name>.', 'remove-variations': 'Remove variations by comma-separated IDs.',
      'rename-variation': 'Rename a variation: <name>.', 'read-translation': 'Display source and translation for --chapter and --verse or an ordered --passage; supports --variations ID[:overwrite|merge],... and --mode prismatic or wordOfGod.',
      'list-patterns': 'List morphological patterns.', 'set-pattern': 'Add a pattern: <text> <prefix|suffix|lexeme>.',
      'remove-pattern': 'Remove a pattern: <text> <prefix|suffix|lexeme>.', 'list-lexicals': 'List lexical entries.',
      'set-distinct-pattern': 'Set a contextual pattern: <context> <prefix|suffix> <text> [--scope segment|word].',
      'remove-distinct-pattern': 'Remove a contextual pattern: <context> <prefix|suffix> [--scope segment|word].',
      'get-lexical': 'Read a lexical entry: <text>.', 'set-lexical': 'Set a lexical value: <text> <root|prefix|suffix> <value>.',
      'remove-lexical': 'Remove a lexical value: <text> <root|prefix|suffix>.',
      'clean-unused-lexical': 'Remove lexical entries unused in the book.',
      'read-lexical': 'Read verse segments and their lexical values.',
      'list-pending-lexicals': 'List pending lexical occurrences in a chapter.',
      'count-pending-lexicals': 'Count pending lexical occurrences in each chapter of a book.',
      'next-pending-lexical': 'Find the next pending lexical occurrence.',
      'previous-pending-lexical': 'Find the previous pending lexical occurrence.',
      'set-word-of-god': 'Mark original segments as Word of God.',
      'remove-word-of-god': 'Unmark original segments.', 'clean-word-of-god': 'Clear verse Word of God marks.',
      'clean-verse-lexical': 'Remove lexical entries used by this verse.',
      'clean-interlinear': 'Clear verse interlinear mappings for an origin.',
      'clean-translation': 'Clear a verse translation and its metadata and variations.',
      'clean-translation-interlinear': 'Clear verse translation scripture links.',
      'clean-translation-variation': 'Clear selected variation overrides in a verse.',
      'derivate-translation-from-lexical': 'Overwrite a verse translation and spans from lexical values.',
      'set-translation': 'Set verse translation text: <text>. Empty text clears the verse.',
      'list-scriptures': 'List available source segment associations.',
      'list-translation-spans': 'List translation spans, sizes and associations.',
      'read-all-translations': 'Display source, translation and variations; --mode prismatic (default) or wordOfGod.',
      'list-variation-suggestions': 'List editor suggestions for a span and variation.',
      'list-registered-variation-suggestions': 'List all registered suggestions for a variation.',
      'add-variation-suggestion': 'Add a suggestion: <original> <translation>.',
      'remove-variation-suggestion': 'Remove a suggestion: <original> <translation>.',
      'set-translation-size': 'Set span size in JavaScript UTF-16 code units.',
      'remove-translation-span': 'Remove a configured span, as setting its size to zero in the editor.',
      'set-translation-scripture': 'Associate a span with a scripture value, or none.',
      'set-translation-word-of-god': 'Set a span Word of God override.',
      'remove-translation-word-of-god': 'Remove a span Word of God override.',
      'set-variation-value': 'Set a variation span override: <value>.',
      'remove-variation-value': 'Remove a variation span override.'
    };
    const names = positional.length ? positional : Object.keys(commandOptions);
    if (!names.every(name => Object.hasOwn(commandOptions, name))) throw new Error(`Unknown command: ${names[0]}`);
    console.log('Usage: si <command> [arguments] [--project DIRECTORY] [options]\n');
    for (const name of names) {
      const optional = name === 'read-translation' ? ['chapter', 'verse', 'passage', 'viewer-config', 'variations', 'origin', 'mode', 'variation-mode']
        : name === 'read-all-translations' ? ['origin', 'mode', 'viewer-config']
        : name === 'set-distinct-pattern' || name === 'remove-distinct-pattern' ? ['scope']
        : name === 'import-book-config' ? ['override', 'include-variations']
        : name === 'next-pending-lexical' || name === 'previous-pending-lexical' ? ['verse', 'segment'] : [];
      console.log(`${name} — ${descriptions[name]}\n  Options: ${commandOptions[name].map(opt => optional.includes(opt) ? `[--${opt} VALUE]` : `--${opt} VALUE`).join(' ') || '(none)'}\n`);
    }
    console.log('All commands accept [--project DIRECTORY] (default: current directory). --target accepts a source or target name; --book is a book key; --chapter and --verse are positive numbers. --span and --segment are zero-based indexes; --segments and --variations are comma-separated; --variation is one variation ID. Navigation --verse and --segment must be given together. See README.md for examples and destructive operations.');
    return;
  }
  if (!Object.hasOwn(commandOptions, command)) throw new Error(`Unknown command: ${command}`);
  for (const option of Object.keys(options)) {
    if (option !== 'project' && !commandOptions[command].includes(option)) throw new Error(`Option --${option} is not valid for ${command}`);
  }
  const projectPath = path.resolve(options['project'] ?? '.', 'index.xenoglosproj');
  const project = { ...await json<Omit<Project, 'path'>>(projectPath), path: path.dirname(projectPath) };
  if (command === 'open') {
    expectPositionals(positional, 0);
    const executable = process.env['SCRIPTURES_INSPECTOR_GUI'];
    if (!executable) throw new Error('GUI executable not configured; use the installed scriptures-inspector launcher');
    await access(executable, constants.X_OK);
    const env = { ...process.env };
    delete env['ELECTRON_RUN_AS_NODE'];
    const child = spawn(executable, [projectPath], { detached: true, stdio: 'ignore', env });
    await new Promise<void>((resolve, reject) => {
      child.once('error', reject);
      child.once('spawn', resolve);
    });
    child.unref();
    return;
  }
  if (!project.target?.books || !Array.isArray(project.structures)) throw new Error('Invalid project: target books or structures are missing');
  if (command === 'list-books') {
    expectPositionals(positional, 0);
    const books = Object.entries(project.target.books).map(([key, value]) => ({ key, name: value.name }));
    outputList(books, ['KEY', 'NAME'], books.map(item => [item.key, item.name]));
    return;
  }
  if (command === 'list-sources') {
    expectPositionals(positional, 0);
    const sources = [...new Set([...structures(project).map(item => item.source), ...(project.translationViewer ?? []).map(item => item.translation)])];
    outputList(sources, ['SOURCE'], sources.map(source => [source]));
    return;
  }
  if (command === 'list-targets') {
    expectPositionals(positional, 0);
    const items = structures(project);
    const targets = Object.fromEntries((['metadata', 'interlinear', 'translation'] as const).map(kind => [kind, [...new Set(items.map(item => item[targetProperty(kind)]).filter((value): value is string => Boolean(value)))]]));
    outputList(targets, ['TYPE', 'TARGET'], Object.entries(targets).flatMap(([kind, values]) => values.map(value => [kind, value])));
    return;
  }
  const kind: Kind = ['read-interlinear', 'clean-interlinear'].includes(command) ? 'interlinear'
    : ['list-variations', 'add-variations', 'remove-variations', 'read-translation', 'clean-translation', 'clean-translation-interlinear', 'clean-translation-variation', 'derivate-translation-from-lexical', 'set-translation', 'list-scriptures', 'list-translation-spans', 'read-all-translations', 'list-variation-suggestions', 'list-registered-variation-suggestions', 'add-variation-suggestion', 'remove-variation-suggestion', 'set-translation-size', 'remove-translation-span', 'set-translation-scripture', 'set-translation-word-of-god', 'remove-translation-word-of-god', 'set-variation-value', 'remove-variation-value', 'rename-variation'].includes(command) ? 'translation' : 'metadata';
  const { target, source } = resolveTarget(project, required(options, 'target'), kind);
  const book = identifier(required(options, 'book'), 'book');
  let underlines: HolyViewerUnderline[] | undefined;
  if (options['viewer-config'] !== undefined) {
    const config = await json<unknown>(options['viewer-config']);
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      throw new Error('Invalid --viewer-config: expected a configuration object');
    }
    if ('underlines' in config && (!Array.isArray(config.underlines) || !config.underlines.every(isHolyViewerUnderline))) {
      throw new Error('Invalid --viewer-config: expected a configuration with a valid underlines array');
    }
    underlines = 'underlines' in config && Array.isArray(config.underlines) ? config.underlines : [];
  }
  if (!(book in project.target.books)) throw new Error(`Unknown target book: ${book}`);
  const associations = getBookTargetAssociationsFn(project.structures, kind).filter(item => item.target === target);
  const sourceNames = [...new Set(associations.flatMap(item => item.sources))];
  const codices = Object.fromEntries(await Promise.all(sourceNames.map(async name =>
    [name, await json<Codex>(sourcePath(project, name, '_.codex'))] as const
  )));
  if (!getBookTargetsFn(associations, codices, book).some(item => item === target)) {
    throw new Error(`Book ${book} is not available for target ${target} in its source configurations`);
  }
  const file = path.join(project.path, 'targets', target, `${book}.json`);
  if (command === 'import-book-config') {
    expectPositionals(positional, 0);
    const fromBook = identifier(required(options, 'from-book'), 'source book');
    if (fromBook === book) throw new Error('Source and destination books must differ');
    if (!Object.hasOwn(project.target.books, fromBook)) throw new Error(`Unknown target book: ${fromBook}`);
    const flag = (name: string, defaultValue: boolean): boolean => {
      const value = options[name];
      if (value === undefined) return defaultValue;
      if (value !== 'yes' && value !== 'no') throw new Error(`Invalid --${name}: use yes or no`);
      return value === 'yes';
    };
    const override = flag('override', false);
    const includeVariations = flag('include-variations', true);
    if (!getBookTargetsFn(associations, codices, fromBook).some(item => item === target)) {
      throw new Error(`Book ${fromBook} is not available for target ${target} in its source configurations`);
    }
    const metadataSource = await json<BookMetadataTarget>(path.join(project.path, 'targets', target, `${fromBook}.json`));
    const metadataDestination = await loadTarget<BookMetadataTarget>(file,
      () => ({ chapters: [], patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] }, lexical: {} }));
    let translationFile: string | undefined;
    let translationDestination: BookTranslationTarget | undefined;
    if (includeVariations) {
      const translationTarget = resolveTarget(project, source, 'translation').target;
      const translationAssociations = getBookTargetAssociationsFn(project.structures, 'translation')
        .filter(item => item.target === translationTarget);
      const translationCodices = Object.fromEntries(await Promise.all(
        [...new Set(translationAssociations.flatMap(item => item.sources))].map(async name =>
          [name, codices[name] ?? await json<Codex>(sourcePath(project, name, '_.codex'))] as const)
      ));
      if (![book, fromBook].every(key => getBookTargetsFn(translationAssociations, translationCodices, key).some(item => item === translationTarget))) {
        throw new Error(`Both books must be available for translation target ${translationTarget}`);
      }
      translationFile = path.join(project.path, 'targets', translationTarget, `${book}.json`);
      const translationSource = await json<BookTranslationTarget>(
        path.join(project.path, 'targets', translationTarget, `${fromBook}.json`)
      );
      translationDestination = await loadTarget<BookTranslationTarget>(translationFile, () => ({ chapters: [], variations: {} }));
      importBookVariations(translationDestination, translationSource);
    }
    importBookMetadata(metadataDestination, metadataSource, override);
    await save(file, metadataDestination);
    if (translationFile && translationDestination) await save(translationFile, translationDestination);
    output({ fromBook, book, target, override, includeVariations });
    return;
  }
  if (kind === 'translation') {
    const translation = await loadTarget<BookTranslationTarget>(file, () => ({ chapters: [], variations: {} }));
    if (command === 'list-variations') {
      expectPositionals(positional, 0);
      const variations = Object.entries(translation.variations).map(([id, value]) => ({ id, name: value.name }));
      outputList(variations, ['ID', 'NAME'], variations.map(item => [item.id, item.name]));
    } else if (command === 'add-variations') {
      expectPositionals(positional, 1);
      if (!positional[0].trim()) throw new Error('Variation name cannot be empty');
      const id = randomUUID();
      translation.variations[id] = { name: positional[0] };
      await save(file, translation);
      console.log(id);
    } else if (command === 'remove-variations') {
      expectPositionals(positional, 0);
      const selected = ids(options);
      for (const id of selected) if (!translation.variations[id]) throw new Error(`Unknown variation: ${id}`);
      for (const id of selected) removeTranslationVariation(translation, id);
      await save(file, translation);
      output({ removed: selected });
    } else if (command === 'rename-variation') {
      expectPositionals(positional, 1);
      const id = required(options, 'variation');
      if (!Object.hasOwn(translation.variations, id)) throw new Error(`Unknown variation: ${id}`);
      if (!positional[0].trim()) throw new Error('Variation name cannot be empty');
      translation.variations[id].name = positional[0];
      await save(file, translation);
      output({ id, name: positional[0] });
    } else if (['list-registered-variation-suggestions', 'add-variation-suggestion', 'remove-variation-suggestion'].includes(command)) {
      expectPositionals(positional, command === 'list-registered-variation-suggestions' ? 0 : 2);
      const id = required(options, 'variation');
      const variation = translation.variations[id];
      if (!variation) throw new Error(`Unknown variation: ${id}`);
      if (command === 'list-registered-variation-suggestions') {
        const suggestions = variation.suggestions ?? [];
        outputList(suggestions, ['ORIGINAL', 'TRANSLATION'], suggestions.map(item => [item.source, item.value]));
      } else {
        const [original, value] = positional;
        if (!original.trim() || !value.length) throw new Error('Original and translation must be nonempty');
        if (command === 'add-variation-suggestion') {
          if (!addVariationSuggestion(translation, id, original, value)) throw new Error('Suggestion already exists');
        } else {
          const index = variation.suggestions?.findIndex(item => item.source === original && item.value === value) ?? -1;
          if (index < 0) throw new Error('Suggestion not found');
          variation.suggestions!.splice(index, 1);
        }
        await save(file, translation);
        output({ source: original, value });
      }
    } else {
      const positionalCount = command === 'set-translation' || command === 'set-variation-value' ? 1 : 0;
      expectPositionals(positional, positionalCount);
      const selected = command === 'read-translation'
        ? selectedTranslationVariations(options)
        : (options['variations'] ? ids(options).map(id => ({ id, mode: 'overwrite' as const })) : []);
      for (const { id } of selected) if (!translation.variations[id]) throw new Error(`Unknown variation: ${id}`);
      const { sourceBook, language } = await sourceData(project, source, book);
      const positions = sourceBook.chapters.flatMap(chapter => chapter?.verses.map(verse =>
        ({ chapter: chapter.chapter, verse: verse.verse })) ?? [])
        .sort((a, b) => a.chapter - b.chapter || a.verse - b.verse);
      let selectedPositions: typeof positions;
      if (command === 'read-translation' && options['passage'] !== undefined) {
        if (options['chapter'] !== undefined || options['verse'] !== undefined) {
          throw new Error('--passage cannot be combined with --chapter or --verse');
        }
        const error = validatePassage(options['passage'], positions);
        if (error) throw new Error(`Invalid --passage: ${error}`);
        const parts = parsePassage(options['passage']);
        selectedPositions = positions.filter(position => passageIncludes(parts, position));
      } else {
        selectedPositions = [{ chapter: numberOption(options, 'chapter'), verse: numberOption(options, 'verse') }];
      }
      const passageResults: Array<{ chapter: number; verse: number; omissionBefore: boolean; lines: TranslationLine[] }> = [];
      let cachedMetadata: BookMetadataTarget | null | undefined;
      for (const [positionIndex, position] of selectedPositions.entries()) {
        const index = findSourceVerse(sourceBook, position.chapter, position.verse);
        const sourceVerse = sourceBook.chapters[index.chapterIndex].verses[index.verseIndex];
        const current = { book, chapter: position.chapter };
        const needsMetadata = ['derivate-translation-from-lexical', 'list-scriptures', 'read-translation', 'read-all-translations', 'set-translation-scripture'].includes(command);
        const metadataTargets = needsMetadata
          ? [...new Set(structures(project).filter(item => item.source === source && item.customTranslationTarget === target).map(item => item.metadataTarget))]
          : [];
        if (needsMetadata && metadataTargets.length !== 1) throw new Error(`Cannot determine unique metadata target for ${target}`);
        const metaTarget = needsMetadata ? identifier(metadataTargets[0], 'target') : '';
        const bookMetadata = cachedMetadata === undefined
          ? (needsMetadata ? await loadTarget<BookMetadataTarget>(path.join(project.path, 'targets', metaTarget, `${book}.json`), () => ({ chapters: [], patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] }, lexical: {} })) : null)
          : cachedMetadata;
        cachedMetadata = bookMetadata;
        const words = bookMetadata ? dataService.splitIntoMatrix(language, metadataService.parsePattern(bookMetadata.patterns, language), sourceVerse.text) : [];
        if (command === 'derivate-translation-from-lexical') {
          if (!bookMetadata) throw new Error('Metadata not available');
          await translationService.derivateAllToCustom(sourceBook, sourceVerse, language, language, { lexical: bookMetadata.lexical, patterns: metadataService.parsePattern(bookMetadata.patterns, language) }, translation, current);
          await save(file, translation);
          output(translation.chapters[index.chapterIndex].verses[index.verseIndex]);
          return;
        }
        if (command === 'set-translation') {
          translationService.updateCustomTranslation(sourceBook, sourceVerse, { value: positional[0] }, translation, current);
          await save(file, translation);
          output(translation.chapters[index.chapterIndex].verses[index.verseIndex]);
          return;
        }
        const scriptures = words.flatMap(word => word.segments.map(segment => ({ index: segment.index, text: segment.word, value: dataService.castSegmentIntoMetadataIndexSerialized(language, segment) })));
        if (command === 'list-scriptures') {
          outputList(scriptures, ['INDEX', 'SEGMENT', 'VALUE'], scriptures.map(item => [item.index, item.text, item.value]));
          return;
        }
        const verse = translation.chapters[index.chapterIndex]?.verses[index.verseIndex];
        if (!verse) throw new Error('Translation verse not found');
        if (command === 'list-translation-spans') {
          const spans = translationService.splitCustomTranslation(verse).map((piece, span) => ({ span, text: piece.segment, size: verse.metadata[span]?.size ?? null, scripture: verse.metadata[span]?.value ?? '', isWordOfGod: verse.metadata[span]?.isWordOfGod ?? false }));
          outputList(spans, ['SPAN', 'TEXT', 'SIZE', 'SCRIPTURE', 'WORD OF GOD'], spans.map(item => [item.span, item.text, item.size ?? '', item.scripture, String(item.isWordOfGod)]));
          return;
        }
        if (command === 'read-all-translations' || command === 'read-translation') {
          const mode = options['mode'] ?? 'prismatic';
          if (mode !== 'prismatic' && mode !== 'wordOfGod') throw new Error(`Invalid --mode: ${mode}; use prismatic or wordOfGod`);
          const pathToSource = structurePath(project, target, options['origin']);
          const mappings = await Promise.all(pathToSource.slice(1).map(async (item, i) => {
            if (!item.interlinearTarget) throw new Error(`Missing interlinear target for ${item.source}`);
            const targetFile = path.join(project.path, 'targets', identifier(item.interlinearTarget, 'target'), `${book}.json`);
            return { origin: pathToSource[i].source, target: await loadTarget<InterlinearTarget>(targetFile, () => ({})) };
          }));
          const color = (segmentIndex: number): number => {
            let chapter = current.chapter;
            let verseNumber = sourceVerse.verse;
            let currentIndex = segmentIndex;
            for (const mapping of mappings.slice().reverse()) {
              const mappedChapter = mapping.target[mapping.origin]?.chapters.find(item => item?.chapter === chapter);
              const mappedVerse = mappedChapter?.verses.find(item => item?.verse === verseNumber);
              const mappedWord = mappedVerse?.words?.[currentIndex];
              if (!mappedChapter || !mappedVerse || !mappedWord || !Number.isInteger(mappedWord.originIndex) || mappedWord.originIndex < 0) return 0;
              currentIndex = mappedWord.originIndex;
              chapter = mappedVerse.originChapter ?? mappedChapter.origin;
              verseNumber = mappedVerse.originVerse;
            }
            return Number(getPresentationColor(currentIndex));
          };
          const ancestorData = mode === 'wordOfGod' ? await Promise.all(pathToSource.slice(0, -1).map(async item => {
            const [data, metadata] = await Promise.all([
              sourceData(project, item.source, book),
              loadTarget<BookMetadataTarget>(
                path.join(project.path, 'targets', identifier(item.metadataTarget, 'target'), `${book}.json`),
                () => ({ chapters: [], patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] }, lexical: {} })
              )
            ]);
            return { ...data, metadata };
          })) : [];
          const matrices = new Map<string, ReturnType<ProjectDataService['splitIntoMatrix']>>();
          const inheritedWordOfGod = (level: number, segmentIndex: number, chapter: number, verseNumber: number): boolean => {
            if (level === 0) return false;
            const mapping = mappings[level - 1];
            const mappedChapter = mapping.target[mapping.origin]?.chapters.find(item => item?.chapter === chapter);
            const mappedVerse = mappedChapter?.verses.find(item => item?.verse === verseNumber);
            const mappedWord = mappedVerse?.words?.[segmentIndex];
            if (!mappedChapter || !mappedVerse || !mappedWord || !Number.isInteger(mappedWord.originIndex) || mappedWord.originIndex < 0) return false;
            const parentChapter = mappedVerse.originChapter ?? mappedChapter.origin;
            const parentVerse = mappedVerse.originVerse;
            const parent = ancestorData[level - 1];
            const key = `${level - 1}:${parentChapter}:${parentVerse}`;
            let matrix = matrices.get(key);
            if (!matrix) {
              const parentIndex = findSourceVerse(parent.sourceBook, parentChapter, parentVerse);
              const parentText = parent.sourceBook.chapters[parentIndex.chapterIndex].verses[parentIndex.verseIndex].text;
              matrix = dataService.splitIntoMatrix(parent.language, metadataService.parsePattern(parent.metadata.patterns, parent.language), parentText);
              matrices.set(key, matrix);
            }
            const word = matrix.find(item => item.segments.some(segment => segment.index === mappedWord.originIndex));
            return Boolean(word && (
              metadataService.getScriptureMetadataWordOfGod(parent.metadata, parent.language, { book, chapter: parentChapter }, parentVerse, word)
              || word.segments.some(segment => inheritedWordOfGod(level - 1, segment.index, parentChapter, parentVerse))
            ));
          };
          const level = pathToSource.length - 1;
          const associations = (segmentIndex: number): string[] => {
            let chapter = current.chapter;
            let verseNumber = sourceVerse.verse;
            let index = segmentIndex;
            const segments = [{ source, index }];
            for (let i = mappings.length - 1; i >= 0; i--) {
              const mapping = mappings[i];
              const mappedChapter = mapping.target[mapping.origin]?.chapters.find(item => item?.chapter === chapter);
              const mappedVerse = mappedChapter?.verses.find(item => item?.verse === verseNumber);
              const mappedWord = mappedVerse?.words?.[index];
              if (!mappedChapter || !mappedVerse || !mappedWord || !Number.isInteger(mappedWord.originIndex) || mappedWord.originIndex < 0) break;
              index = mappedWord.originIndex;
              segments.push({ source: mapping.origin, index });
              chapter = mappedVerse.originChapter ?? mappedChapter.origin;
              verseNumber = mappedVerse.originVerse;
            }
            return segments.map(segment => `${segment.source}:${book}:${chapter}:${verseNumber}:${segment.index}`);
          };
          let contextChapter = current.chapter;
          let contextVerse = sourceVerse.verse;
          for (const mapping of mappings.slice().reverse()) {
            const mappedChapter = mapping.target[mapping.origin]?.chapters.find(item => item?.chapter === contextChapter);
            const mappedVerse = mappedChapter?.verses.find(item => item?.verse === contextVerse);
            if (!mappedChapter || !mappedVerse) break;
            contextChapter = mappedVerse.originChapter ?? mappedChapter.origin;
            contextVerse = mappedVerse.originVerse;
          }
          const fromRelated = (segmentIndex: number) => inheritedWordOfGod(level, segmentIndex, current.chapter, sourceVerse.verse);
          const ownWordOfGod = (word: typeof words[number]) => bookMetadata !== null && metadataService.getScriptureMetadataWordOfGod(bookMetadata, language, current, sourceVerse.verse, word);
          const original = words.flatMap(word => [
            ...word.segments.map(segment => ({
              text: segment.word, color: color(segment.index),
              ...(underlines ? { associations: associations(segment.index) } : {}),
              ...(mode === 'wordOfGod' ? { wordOfGod: ownWordOfGod({ segments: [segment] }) || fromRelated(segment.index) } : {})
            })),
            ...(word.separator ? [{ text: word.separator, color: 0, ...(mode === 'wordOfGod' ? { wordOfGod: false } : {}) }] : [])
          ]);
          const pieces = translationService.splitCustomTranslation(verse);
          const buildLine = (selections: VariationSelection[]) => {
            const inputs = pieces.map((piece, i) => ({
              text: piece.segment,
              variations: Object.fromEntries(selections.map(({ id }) => [id, verse.variations?.[id]?.[String(i)]]))
            }));
            const resolved = composeVariationPieces(inputs.flatMap((piece, i) => [
              piece,
              ...(pieces[i].hasTrailingSpace ? [{ text: ' ', variations: {} }] : [])
            ]), selections);
            let cursor = 0;
            return pieces.flatMap((piece, i) => {
              const linked = getSerializedSegmentIndex(verse.metadata[i]?.value ?? '');
              const sourceWord = linked === null ? undefined : words.find(word => word.segments.some(segment => segment.index === linked));
              const text = resolved[cursor++].text;
              const space = piece.hasTrailingSpace ? resolved[cursor++].text : '';
              const result = {
                text: underlines ? text : text + space,
                color: linked === null ? 0 : color(linked),
                ...(underlines ? { associations: linked === null ? [] : associations(linked) } : {}),
                ...(mode === 'wordOfGod' ? {
                  wordOfGod: Boolean(verse.metadata[i]?.isWordOfGod)
                    || Boolean(sourceWord && ownWordOfGod(sourceWord))
                    || (linked !== null && fromRelated(linked))
                } : {})
              };
              return underlines && space ? [result, { text: space, color: 0, associations: [] }] : [result];
            });
          };
          let lines: TranslationLine[] = [
            { id: 'original', name: source, pieces: original },
            { id: 'custom', name: 'Custom translation', pieces: buildLine(command === 'read-translation' ? selected : []) },
            ...(command === 'read-all-translations'
              ? Object.entries(translation.variations).map(([id, variation]) => ({ id, name: variation.name, pieces: buildLine([{ id, mode: 'overwrite' }]) }))
              : [])
          ];
          if (underlines) {
            lines = lines.map(line => ({
              ...line,
              pieces: underlinePieces(line.pieces, underlines!, {
                book, chapter: contextChapter, verse: contextVerse, source, target,
                translation: line.id !== 'original'
              }).map(({ associations: _associations, ...piece }) => piece)
            }));
          }
          if (options['passage'] !== undefined) {
            const previous = selectedPositions[positionIndex - 1];
            const previousIndex = previous ? positions.findIndex(item =>
              item.chapter === previous.chapter && item.verse === previous.verse) : -1;
            const currentIndex = positions.findIndex(item => item.chapter === position.chapter && item.verse === position.verse);
            passageResults.push({ ...position, omissionBefore: Boolean(previous && currentIndex > previousIndex + 1), lines });
            continue;
          }
          if (!process.stdout.isTTY) output(lines);
          else printTranslationLines(lines, mode);
          return;
        }
        if (['set-translation-size', 'remove-translation-span', 'set-translation-scripture', 'set-translation-word-of-god', 'remove-translation-word-of-god', 'set-variation-value', 'remove-variation-value', 'list-variation-suggestions'].includes(command)) {
          const span = indexOption(options, 'span');
          const pieces = translationService.splitCustomTranslation(verse);
          if (span >= pieces.length) throw new Error(`Unknown translation span: ${span}`);
          if (command === 'list-variation-suggestions') {
            const id = required(options, 'variation');
            if (!Object.hasOwn(translation.variations, id)) throw new Error(`Unknown variation: ${id}`);
            const suggestions = translationService.getVariationDataListOptions(translation, verse.metadata[span]?.value ?? '', id);
            outputList(suggestions, ['VALUE'], suggestions.map(value => [value]));
            return;
          }
          if (command === 'set-translation-size') {
            const size = indexOption(options, 'size');
            if (!size) throw new Error('Size must be positive; use remove-translation-span to remove a span');
            let start = 0;
            for (const metadata of verse.metadata.slice(0, span)) {
              start += metadata.size;
              start += verse.text.slice(start).match(/^ */)?.[0].length ?? 0;
            }
            const available = verse.text.length - start;
            if (size > available) throw new Error(`Size exceeds remaining translation text (${available} UTF-16 units)`);
            translationService.onChangeWordSpan(current, verse, span, { value: String(size) });
          } else if (command === 'remove-translation-span') {
            if (!verse.metadata[span]) throw new Error('Translation span has no metadata to remove');
            translationService.removeWordSpan(current, verse, span);
          } else if (command === 'set-translation-scripture') {
            const value = required(options, 'scripture');
            if (value !== 'none' && !scriptures.some(item => item.value === value)) throw new Error(`Unknown scripture: ${value}`);
            if (!verse.metadata[span]) throw new Error('Set the span size before assigning a scripture');
            translationService.saveCustomTranslationInterlinearMetadata(sourceBook, sourceVerse, translation, current, value === 'none' ? '' : value, span);
          } else if (command === 'set-translation-word-of-god' || command === 'remove-translation-word-of-god') {
            if (!verse.metadata[span]) throw new Error('Set the span size before changing its Word of God override');
            translationService.setAsWordOfGodOverriding(sourceBook, sourceVerse, translation, current, command === 'set-translation-word-of-god', span);
          } else {
            const id = required(options, 'variation');
            if (!Object.hasOwn(translation.variations, id)) throw new Error(`Unknown variation: ${id}`);
            translationService.updateVariationValue(current, span, verse.variations, id, command === 'set-variation-value' ? positional[0] : '');
            if (command === 'set-variation-value') {
              translationService.registerVariationSuggestion(translation, current, verse.metadata[span]?.value ?? '', id, positional[0]);
            }
          }
          await save(file, translation);
          output({ span, metadata: verse.metadata[span] ?? null, variations: verse.variations });
          return;
        }
        if (command === 'clean-translation' || command === 'clean-translation-interlinear' || command === 'clean-translation-variation') {
          if (command === 'clean-translation') {
            translationService.cleanCustomTranslation(sourceBook, { value: verse.text }, translation, current, sourceVerse);
          } else if (command === 'clean-translation-interlinear') {
            translationService.cleanInterlinear(sourceBook, translation, current, sourceVerse);
          } else {
            const selectedIds = ids(options);
            for (const id of selectedIds) if (!translation.variations[id]) throw new Error(`Unknown variation: ${id}`);
            const pieces = translationService.splitCustomTranslation(verse);
            for (const id of selectedIds) {
              for (let i = 0; i < pieces.length; i++) translationService.updateVariationValue(current, i, verse.variations, id, '');
            }
          }
          await save(file, translation);
          output({ cleared: command });
        }
      }
      if (options['passage'] !== undefined) {
        if (!process.stdout.isTTY) output(passageResults);
        else {
          for (const result of passageResults) {
            if (result.omissionBefore) console.log('[...]');
            console.log(`${book} ${result.chapter}:${result.verse}`);
            printTranslationLines(result.lines, options['mode'] ?? 'prismatic');
          }
        }
      }
    }
    return;
  }
  if (kind === 'interlinear') {
    expectPositionals(positional, 0);
    const interlinear = await loadTarget<InterlinearTarget>(file, () => ({}));
    const chapter = numberOption(options, 'chapter');
    const verse = numberOption(options, 'verse');
    if (command === 'clean-interlinear') {
      const origin = required(options, 'origin');
      if (!Object.hasOwn(interlinear, origin)) throw new Error(`Unknown interlinear origin: ${origin}`);
      const { sourceBook } = await sourceData(project, source, book);
      const index = findSourceVerse(sourceBook, chapter, verse);
      interlinearService.cleanTranslationInterlinear(interlinear, origin, { book, chapter }, sourceBook.chapters[index.chapterIndex].verses[index.verseIndex]);
      await save(file, interlinear);
      output({ cleared: command, origin });
      return;
    }
    const result = Object.fromEntries(Object.entries(interlinear).flatMap(([key, value]) => {
      const matches = value.chapters.filter(item => item?.chapter === chapter).flatMap(item => item.verses.filter(entry => entry?.verse === verse));
      return matches.length ? [[key, matches]] : [];
    }));
    output(result);
    return;
  }
  const metadata = await loadTarget<BookMetadataTarget>(file, () => ({ chapters: [], patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] }, lexical: {} }));
  normalizeDistinctPatterns(metadata.patterns);
  if (command === 'list-patterns') {
    expectPositionals(positional, 0);
    const distinct = Object.entries(metadata.patterns.distinct?.segment ?? {}).flatMap(([segment, pattern]) =>
      (['prefix', 'suffix'] as const).flatMap(type =>
        pattern[type] ? [['distinct', `${segment} (${type}: ${pattern[type]})`]] : []
      )
    );
    const wordPatterns = Object.entries(metadata.patterns.distinct?.word ?? {}).flatMap(([word, pattern]) =>
      (['prefix', 'suffix'] as const).flatMap(type =>
        pattern[type] ? [['word-distinct', `${word} (${type}: ${pattern[type]})`]] : []
      )
    );
    outputList(metadata.patterns, ['TYPE', 'PATTERN'], [
      ...(['prefix', 'suffix', 'lexeme'] as const).flatMap(type => metadata.patterns[type].map(pattern => [type, pattern])),
      ...distinct,
      ...wordPatterns
    ]);
    return;
  }
  if (command === 'list-lexicals') {
    expectPositionals(positional, 0);
    outputList(metadata.lexical, ['KEY', 'ROOT', 'PREFIX', 'SUFFIX'], Object.entries(metadata.lexical).map(([key, value]) => [key, value.value ?? '', value.prefix ?? '', value.suffix ?? '']));
    return;
  }
  const { sourceBook, language } = await sourceData(project, source, book);
  const normalize = language.normalizeFn ?? ((value: string) => value);
  if (command === 'count-pending-lexicals') {
    expectPositionals(positional, 0);
    const counts = pendingLexicalService.countByChapter(sourceBook, metadata, language);
    outputList(counts, ['CHAPTER', 'PENDING'], counts.map(item => [item.chapter, item.pending]));
    return;
  }
  if (['list-pending-lexicals', 'next-pending-lexical', 'previous-pending-lexical'].includes(command)) {
    expectPositionals(positional, 0);
    const chapter = numberOption(options, 'chapter');
    const chapterData = sourceBook.chapters.find(item => item?.chapter === chapter);
    if (!chapterData) throw new Error(`Source chapter not found: ${chapter}`);
    const patterns = metadataService.parsePattern(metadata.patterns, language);
    const fields = pendingLexicalService.fields(chapterData, metadata, language, patterns);
    const pending = fields.filter(field => field.pending).map(({ pending: _pending, ...field }, index) => ({ number: index + 1, ...field }));
    const headers = ['#', 'VERSE', 'WORD', 'SEGMENT', 'TEXT', 'KEY', 'MORPHEME', 'RULE'];
    const row = (item: typeof pending[number]): Array<string | number> =>
      [item.number, item.verse, item.wordIndex, item.segmentIndex, item.segment, item.key, item.morpheme, item.lexicalRule];
    if (command === 'list-pending-lexicals') {
      outputList(pending, headers, pending.map(row));
    } else {
      const hasVerse = options['verse'] !== undefined;
      const hasSegment = options['segment'] !== undefined;
      if (hasVerse !== hasSegment) throw new Error('--verse and --segment must be supplied together');
      let anchor = -1;
      if (hasVerse) {
        const verse = numberOption(options, 'verse');
        const segment = required(options, 'segment');
        if (!/^(0|[1-9]\d*)$/.test(segment) || !Number.isSafeInteger(Number(segment))) throw new Error(`Invalid --segment: ${segment}`);
        anchor = fields.findIndex(field => field.verse === verse && field.segmentIndex === Number(segment));
        if (anchor < 0) throw new Error(`Source segment not found: ${chapter}:${verse} segment ${segment}`);
      }
      const direction = command === 'next-pending-lexical' ? 1 : -1;
      let selected = -1;
      let wrapped = false;
      if (pending.length) {
        const candidates = fields.map((field, index) => field.pending ? index : -1).filter(index => index >= 0);
        const relative = direction === 1 ? candidates.find(index => index > anchor) : [...candidates].reverse().find(index => index < anchor);
        wrapped = relative === undefined && hasVerse;
        selected = relative ?? (direction === 1 ? candidates[0] : candidates[candidates.length - 1]);
      }
      const position = selected < 0 ? 0 : fields.slice(0, selected + 1).filter(field => field.pending).length;
      const item = position ? pending[position - 1] : null;
      const result = { total: pending.length, position, wrapped, item };
      if (process.stdout.isTTY) console.log(`Pending: ${position}/${pending.length}${wrapped ? ' (wrapped)' : ''}`);
      outputList(result, headers, item ? [row(item)] : []);
    }
  } else if (command === 'read-metadata') {
    expectPositionals(positional, 0);
    const chapter = numberOption(options, 'chapter');
    const verse = numberOption(options, 'verse');
    findSourceVerse(sourceBook, chapter, verse);
    const verses = metadata.chapters.find(item => item?.chapter === chapter)?.verses ?? [];
    const entry = verses.find(item => metadataVerseMatches(item?.verse, verse));
    output(entry?.metadata ?? {});
  } else if (command === 'get-lexical') {
    expectPositionals(positional, 1);
    const key = normalize(positional[0]);
    if (!metadata.lexical[key]) throw new Error(`Lexical not found: ${key}`);
    output({ key, ...metadata.lexical[key] });
  } else if (command === 'set-pattern' || command === 'remove-pattern') {
    expectPositionals(positional, 2);
    const type = patternType(positional[1]);
    const word = normalize(positional[0]);
    if (!word) throw new Error('Pattern cannot be empty');
    if (command === 'set-pattern') patternService.addPattern(metadata.patterns, type, language, word);
    else {
      const index = metadata.patterns[type].findIndex(pattern => normalize(pattern) === word);
      if (index < 0) throw new Error(`Pattern not found: ${word}`);
      patternService.deletePattern(metadata.patterns, type, index);
    }
    await save(file, metadata);
    output(metadata.patterns);
  } else if (command === 'set-distinct-pattern' || command === 'remove-distinct-pattern') {
    expectPositionals(positional, command === 'set-distinct-pattern' ? 3 : 2);
    const segment = positional[0];
    const type = distinctPatternType(positional[1]);
    const scope = options['scope'] ?? 'segment';
    if (scope !== 'segment' && scope !== 'word') throw new Error(`Invalid pattern scope: ${scope}`);
    if (command === 'set-distinct-pattern') {
      patternService.addDistinctPattern(metadata.patterns, type, language, segment, positional[2], scope);
    } else {
      const entries = metadata.patterns.distinct?.[scope];
      const keys = Object.keys(entries ?? {}).filter(item => normalize(item) === normalize(segment) && entries?.[item]?.[type]);
      if (keys.length > 1) throw new Error(`Ambiguous distinct patterns: ${segment} (${type})`);
      const key = keys[0];
      if (!key || !entries?.[key]?.[type]) {
        throw new Error(`Distinct pattern not found: ${segment} (${type})`);
      }
      patternService.deleteDistinctPattern(metadata.patterns, key, type, scope);
    }
    await save(file, metadata);
    output(metadata.patterns);
  } else if (command === 'set-lexical') {
    expectPositionals(positional, 3);
    if (!normalize(positional[0])) throw new Error('Lexical key cannot be empty');
    metadataService.updateLexical({ book }, metadata, language, positional[0], positional[2], morpheme(positional[1]));
    await save(file, metadata);
    output(metadata.lexical[normalize(positional[0])] ?? null);
  } else if (command === 'remove-lexical') {
    expectPositionals(positional, 2);
    const key = normalize(positional[0]);
    const type = morpheme(positional[1]);
    const entry = metadata.lexical[key];
    if (!entry || !((type === 'root' ? 'value' : type) in entry)) throw new Error(`Lexical not found: ${key} (${type})`);
    removeLexical(metadata, key, type);
    await save(file, metadata);
    output({ key, removed: type });
  } else if (command === 'read-lexical') {
    expectPositionals(positional, 0);
    const verse = findSourceVerse(sourceBook, numberOption(options, 'chapter'), numberOption(options, 'verse'));
    const parsed = metadataService.parsePattern(metadata.patterns, language);
    const words = dataService.splitIntoMatrix(language, parsed, verse.text);
    const segments = words.flatMap(word => word.segments.map(segment => ({ ...segment, lexical: dataService.getLexical(metadata, language, segment.word, segment.morpheme) })));
    if (process.stdout.isTTY && !process.env['NO_COLOR']) {
      const colors = ['211;1;1', '236;106;0', '206;203;0', '77;187;5', '1;146;165', '59;0;168', '206;1;179'];
      for (const segment of segments) {
        const color = colors[segment.index % colors.length];
        const word = `\x1b[38;2;${color}m${segment.word}\x1b[0m`;
        const lexical = segment.lexical.value ? `\x1b[38;2;${color}m${segment.lexical.value}\x1b[0m\t${segment.morpheme}` : '<empty>';
        console.log(`${word}\t${lexical}`);
      }
    } else output(segments);
  } else if (['set-word-of-god', 'remove-word-of-god', 'clean-word-of-god', 'clean-verse-lexical'].includes(command)) {
    expectPositionals(positional, 0);
    const chapter = numberOption(options, 'chapter');
    const verse = numberOption(options, 'verse');
    const index = findSourceVerse(sourceBook, chapter, verse);
    const sourceVerse = sourceBook.chapters[index.chapterIndex].verses[index.verseIndex];
    const current = { book, chapter };
    const words = dataService.splitIntoMatrix(language, metadataService.parsePattern(metadata.patterns, language), sourceVerse.text);
    if (command === 'clean-word-of-god') {
      metadataService.cleanWordOfGodFromVerse(metadata, current, verse);
    } else if (command === 'clean-verse-lexical') {
      metadataService.cleanLexical(current, metadata, words, language);
    } else {
      const raw = required(options, 'segments').split(',');
      if (raw.some(value => !/^(0|[1-9]\d*)$/.test(value) || !Number.isSafeInteger(Number(value))) || new Set(raw).size !== raw.length) throw new Error('Invalid --segments list');
      const allSegments = words.flatMap(word => word.segments);
      const selected = raw.map(value => {
        const segment = allSegments.find(item => item.index === Number(value));
        if (!segment) throw new Error(`Unknown segment index: ${value}`);
        return segment;
      });
      for (const segment of selected) metadataService.setAsWordOfGod(command === 'set-word-of-god', metadata, language, current, sourceVerse, index.verseIndex, { segments: [segment] });
    }
    await save(file, metadata);
    output({ updated: command });
  } else if (command === 'clean-unused-lexical') {
    expectPositionals(positional, 0);
    const removed = cleanUnusedLexical(metadata, sourceBook, language, dataService, metadataService);
    await save(file, metadata);
    output({ removed });
  }
}

main().catch(error => {
  console.error(`scriptures-inspector: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
