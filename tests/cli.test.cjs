const { test, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const cli = path.join(root, 'cli/dist/index.mjs');
const bible = path.join(root, 'projects/bible');
let project;

beforeEach(() => {
  project = fs.mkdtempSync(path.join(os.tmpdir(), 'scriptures-cli-test-'));
  const projectConfig = JSON.parse(fs.readFileSync(path.join(bible, 'index.xenoglosproj'), 'utf8'));
  fs.writeFileSync(path.join(project, 'index.xenoglosproj'), JSON.stringify(projectConfig));
  for (const relative of [
    'sources/hebrew-stuttgartensia/_.codex',
    'sources/hebrew-stuttgartensia/GEN.json',
    'sources/greek-septuagint/_.codex',
    'sources/greek-septuagint/GEN.json',
    'sources/geez-mashafa-qeddus/_.codex',
    'sources/geez-mashafa-qeddus/GEN.json',
    'sources/samaritan-pentateuch/_.codex',
    'sources/samaritan-pentateuch/GEN.json',
    'targets/geez-mashafa-qeddus-custom-portuguese-metadata/GEN.json',
    'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json',
    'targets/samaritan-pentateuch-custom-portuguese-metadata/GEN.json',
    'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json',
    'targets/greek-septuagint-hebrew-stuttgartensia-interlinear/GEN.json'
  ]) {
    const destination = path.join(project, relative);
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    fs.copyFileSync(path.join(bible, relative), destination);
  }
});

afterEach(() => fs.rmSync(project, { recursive: true, force: true }));

function run(...args) {
  return spawnSync(process.execPath, [cli, ...args], { cwd: project, encoding: 'utf8' });
}

function success(...args) {
  const result = run(...args);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

const target = ['--target', 'hebrew-stuttgartensia', '--book', 'GEN'];
const verse = ['--chapter', '1', '--verse', '1'];

test('imports book configurations and merges variation suggestions without changing verses', () => {
  const metadataPath = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata');
  const translationPath = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation');
  const metadataFile = path.join(metadataPath, 'GEN.json');
  const translationFile = path.join(translationPath, 'GEN.json');
  const destinationMetadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
  const destinationTranslation = JSON.parse(fs.readFileSync(translationFile, 'utf8'));
  destinationMetadata.lexical.importtest = { value: 'destination' };
  destinationTranslation.variations.importtest = {
    name: 'Destination', suggestions: [{ source: 'source', value: 'existing' }]
  };
  fs.writeFileSync(metadataFile, JSON.stringify(destinationMetadata));
  fs.writeFileSync(translationFile, JSON.stringify(destinationTranslation));
  const sourceMetadata = {
    chapters: [], lexical: { importtest: { value: 'imported' }, newword: { value: 'new' } },
    patterns: { prefix: ['import-prefix'], suffix: [], lexeme: [] }
  };
  const sourceTranslation = {
    chapters: [], variations: {
      importtest: { name: 'Source', suggestions: [
        { source: 'source', value: 'existing' }, { source: 'source', value: 'new' }
      ] },
      another: { name: 'Another', suggestions: [{ source: 'word', value: 'value' }] }
    }
  };
  fs.writeFileSync(path.join(metadataPath, 'EXO.json'), JSON.stringify(sourceMetadata));
  fs.writeFileSync(path.join(translationPath, 'EXO.json'), JSON.stringify(sourceTranslation));
  const args = [...target, '--from-book', 'EXO'];
  success('import-book-config', ...args);
  success('import-book-config', ...args);
  let metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
  const translation = JSON.parse(fs.readFileSync(translationFile, 'utf8'));
  assert.equal(metadata.lexical.importtest.value, 'destination');
  assert.equal(metadata.lexical.newword.value, 'new');
  assert.ok(metadata.patterns.prefix.includes('import-prefix'));
  assert.deepEqual(translation.variations.importtest, { name: 'Destination', suggestions: [
    { source: 'source', value: 'existing' }, { source: 'source', value: 'new' }
  ] });
  assert.deepEqual(translation.variations.another, sourceTranslation.variations.another);
  assert.deepEqual(translation.chapters, destinationTranslation.chapters);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(translationPath, 'EXO.json'), 'utf8')), sourceTranslation);
  success('import-book-config', ...args, '--override', 'yes', '--include-variations', 'no');
  metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
  assert.equal(metadata.lexical.importtest.value, 'imported');
  assert.deepEqual(JSON.parse(fs.readFileSync(translationFile, 'utf8')), translation);
  const snapshot = fs.readFileSync(metadataFile, 'utf8');
  for (const invalid of [
    [...target, '--from-book', 'GEN'], [...target, '--from-book', 'MAT'],
    [...args, '--override', 'maybe'], [...args, '--include-variations', 'maybe']
  ]) assert.notEqual(run('import-book-config', ...invalid).status, 0);
  assert.equal(fs.readFileSync(metadataFile, 'utf8'), snapshot);
  fs.unlinkSync(path.join(translationPath, 'EXO.json'));
  assert.notEqual(run('import-book-config', ...args).status, 0);
  assert.equal(fs.readFileSync(metadataFile, 'utf8'), snapshot);
  assert.deepEqual(JSON.parse(fs.readFileSync(translationFile, 'utf8')), translation);
});

test('rejects target books not configured in their associated sources without modifying files', () => {
  const invalidBook = 'MAT';
  const existing = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation', `${invalidBook}.json`);
  const original = '{"chapters":[],"variations":{}}\n';
  fs.writeFileSync(existing, original);
  const invalid = [
    ['add-variations', 'Test', '--target', 'hebrew-stuttgartensia', '--book', invalidBook],
    ['set-pattern', 'test', 'prefix', '--target', 'hebrew-stuttgartensia', '--book', invalidBook],
    ['clean-interlinear', '--target', 'greek-septuagint-hebrew-stuttgartensia-interlinear', '--book', invalidBook,
      '--chapter', '1', '--verse', '1', '--origin', 'hebrew-stuttgartensia']
  ];
  for (const args of invalid) {
    const result = run(...args);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /not available for target/);
  }
  assert.equal(fs.readFileSync(existing, 'utf8'), original);
  for (const name of ['hebrew-stuttgartensia-portuguese-metadata', 'greek-septuagint-hebrew-stuttgartensia-interlinear']) {
    assert.equal(fs.existsSync(path.join(project, 'targets', name, `${invalidBook}.json`)), false);
  }
});

test('requires both interlinear sources to list the requested book', () => {
  const file = path.join(project, 'sources/greek-septuagint/_.codex');
  const codex = JSON.parse(fs.readFileSync(file, 'utf8'));
  delete codex.books.GEN;
  fs.writeFileSync(file, JSON.stringify(codex));
  const result = run('read-interlinear', '--target', 'greek-septuagint-hebrew-stuttgartensia-interlinear',
    '--book', 'GEN', ...verse);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /not available for target/);
  assert.equal(run('list-variations', ...target).status, 0);
});

function translationText(...args) {
  const lines = JSON.parse(success('read-translation', ...args));
  assert.deepEqual(lines.map(line => line.id), ['original', 'custom']);
  return lines[1].pieces.map(piece => piece.text).join('');
}

test('reads an ordered passage across chapters and rejects invalid references', () => {
  const sourcePath = path.join(project, 'sources/hebrew-stuttgartensia/GEN.json');
  const sourceBook = JSON.parse(fs.readFileSync(sourcePath, 'utf8'));
  sourceBook.chapters = sourceBook.chapters.slice(0, 2);
  sourceBook.chapters[0].verses = sourceBook.chapters[0].verses.slice(0, 3);
  sourceBook.chapters[1].verses = sourceBook.chapters[1].verses.slice(0, 1);
  fs.writeFileSync(sourcePath, JSON.stringify(sourceBook));
  for (const [chapter, number] of [[1, 1], [1, 2], [1, 3], [2, 1]]) {
    success('set-translation', `Text ${chapter}:${number}`, ...target,
      '--chapter', String(chapter), '--verse', String(number));
  }
  const result = JSON.parse(success('read-translation', ...target, '--passage', '1:1; 1:3; 2:1'));
  assert.deepEqual(result.map(item => [item.chapter, item.verse, item.omissionBefore]), [
    [1, 1, false], [1, 3, true], [2, 1, false]
  ]);
  assert.equal(result[1].lines[1].pieces.map(piece => piece.text).join(''), 'Text 1:3');
  assert.deepEqual(JSON.parse(success('read-translation', ...target, '--passage', '1'))
    .map(item => item.verse), [1, 2, 3]);
  assert.deepEqual(JSON.parse(success('read-translation', ...target, '--passage', '1:2-3; 2:1'))
    .map(item => item.omissionBefore), [false, false, false]);
  for (const args of [
    ['--passage', '2:1; 1:1'], ['--passage', '1:999'],
    ['--passage', '1:1;', ...verse], ['--passage', '1:1-0'],
    ['--passage', '1:1', ...verse]
  ]) {
    assert.notEqual(run('read-translation', ...target, ...args).status, 0, args.join(' '));
  }
});

test('imports viewer underlines for original segments and exact translation ranges', () => {
  const translationFile = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json');
  const translation = JSON.parse(fs.readFileSync(translationFile, 'utf8'));
  const scriptures = JSON.parse(success('list-scriptures', ...target, ...verse));
  translation.chapters[0].verses[0] = {
    verse: 1, text: 'Hello world', metadata: [
      { size: 5, value: scriptures[0].value },
      { size: 5, value: '' }
    ], variations: {}
  };
  fs.writeFileSync(translationFile, JSON.stringify(translation));
  const configPath = path.join(project, 'viewer.json');
  const config = { underlines: [
    { kind: 'original', book: 'GEN', chapter: 1, verse: 1, source: 'hebrew-stuttgartensia',
      start: 0, end: 1, label: 'x', associations: ['hebrew-stuttgartensia:GEN:1:1:0'] },
    { kind: 'translation', book: 'GEN', chapter: 1, verse: 1, source: 'hebrew-stuttgartensia',
      target: 'hebrew-stuttgartensia-custom-portuguese-translation', start: 7, end: 10, label: 'orl' }
  ] };
  fs.writeFileSync(configPath, JSON.stringify(config));
  for (const command of ['read-translation', 'read-all-translations']) {
    const lines = JSON.parse(success(command, ...target, ...verse, '--viewer-config', configPath));
    assert.equal(lines[0].pieces[0].underlined, true);
    assert.equal(lines[1].pieces.filter(piece => piece.underlined).map(piece => piece.text).join(''), 'Helloorl');
    assert.equal(lines[1].pieces.map(piece => piece.text).join(''), 'Hello world');
    assert.ok(lines.every(line => line.pieces.every(piece => !('associations' in piece))));
  }
  const passage = JSON.parse(success('read-translation', ...target, '--passage', '1:1', '--viewer-config', configPath));
  assert.equal(passage[0].lines[0].pieces[0].underlined, true);
  const quote = value => `'${value.replace(/'/g, "'\\''")}'`;
  const args = [process.execPath, cli, 'read-translation', '--project', project, ...target, ...verse, '--viewer-config', configPath];
  const terminal = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'],
    { encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } });
  assert.equal(terminal.status, 0, terminal.stderr);
  assert.match(terminal.stdout, /\x1b\[4mHello\x1b\[24m/);
  assert.match(terminal.stdout, /\x1b\[4morl\x1b\[24m/);
  fs.writeFileSync(configPath, JSON.stringify({ underlines: [{ kind: 'translation' }] }));
  assert.notEqual(run('read-translation', ...target, ...verse, '--viewer-config', configPath).status, 0);
});

test('help documents every command without a project and supports a command topic', () => {
  const result = run('help');
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /set-variation-value.*<value>/);
  assert.match(result.stdout, /list-scriptures/);
  assert.match(success('help', 'set-translation-size'), /--span VALUE --size VALUE/);
  assert.match(success('help', 'read-translation'), /--variation-mode VALUE/);
  assert.match(success('help', 'read-translation'), /ID\[:overwrite\|merge\]/);
  assert.notEqual(run('help', 'not-a-command').status, 0);
});

test('read-translation combines per-variation modes independently in selection order', () => {
  const first = success('add-variations', 'First', ...target);
  const second = success('add-variations', 'Second', ...target);
  const third = success('add-variations', 'Third', ...target);
  const fourth = success('add-variations', 'Fourth', ...target);
  success('clean-translation', ...target, ...verse);
  success('set-translation', 'Base other', ...target, ...verse);
  success('set-translation-size', ...target, ...verse, '--span', '0', '--size', '4');
  for (const [id, value] of [[first, 'One'], [second, 'Two'], [third, 'Three'], [fourth, 'Four']]) {
    success('set-variation-value', value, ...target, ...verse, '--span', '0', '--variation', id);
  }
  const selected = `${first}:merge,${second}:overwrite,${third}:merge,${fourth}:overwrite`;
  assert.equal(translationText(...target, ...verse, '--variations', selected), 'Four (One; Three) other');
  assert.equal(translationText(...target, ...verse, '--variations',
    `${fourth}:overwrite,${first}:merge,${second}:overwrite,${third}:merge`), 'Two (One; Three) other');
  assert.equal(translationText(...target, ...verse, '--variations',
    `${first},${second}:overwrite,${third}`, '--variation-mode', 'merge'), 'Two (One; Three) other');
  assert.equal(translationText(...target, ...verse, '--variations',
    `${first}:merge,${second}:merge`), 'Base (One; Two) other');
  const lines = JSON.parse(success('read-translation', ...target, ...verse, '--variations', selected, '--mode', 'wordOfGod'));
  assert.equal(lines[1].pieces[0].text, 'Four (One; Three) ');
  assert.equal(typeof lines[1].pieces[0].wordOfGod, 'boolean');
  for (const invalid of [
    `${first}:invalid`, `${first}:`, `:${'merge'}`, `${first}:merge:overwrite`,
    `${first}:merge,${first}:overwrite`, `${first}:merge,`, 'missing:merge'
  ]) {
    const result = run('read-translation', ...target, ...verse, '--variations', invalid);
    assert.notEqual(result.status, 0, invalid);
    assert.match(result.stderr, /Invalid --variations|Duplicate variation|Unknown variation/);
  }
  assert.notEqual(run('read-translation', ...target, ...verse, '--variation-mode', 'invalid').status, 0);
});

test('reads empty, trim and literal-space overrides consistently in both display modes', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json');
  const book = JSON.parse(fs.readFileSync(file, 'utf8'));
  book.variations = { numbers: { name: 'Numbers' }, empty: { name: 'Empty' }, literal: { name: 'Literal' } };
  book.chapters[0].verses[0] = {
    verse: 1, text: 'cento e sessenta e dois anos',
    metadata: [5, 1, 8, 1, 4, 4].map(size => ({ size, value: '' })),
    variations: {
      numbers: { 0: { value: '1' }, 1: { trim: true }, 2: { value: '6' }, 3: { trim: true }, 4: { value: '2' } },
      empty: { 1: { empty: true } },
      literal: { 1: { value: ' ' } }
    }
  };
  book.chapters[0].verses[0].metadata[0].isWordOfGod = true;
  fs.writeFileSync(file, JSON.stringify(book));
  for (const mode of ['prismatic', 'wordOfGod']) {
    assert.equal(translationText(...target, ...verse, '--variations', 'numbers', '--mode', mode), '162 anos');
    assert.equal(translationText(...target, ...verse, '--variations', 'empty', '--mode', mode), 'cento  sessenta e dois anos');
    assert.equal(translationText(...target, ...verse, '--variations', 'literal', '--mode', mode), 'cento   sessenta e dois anos');
    const lines = JSON.parse(success('read-all-translations', ...target, ...verse, '--mode', mode));
    assert.equal(lines.find(line => line.id === 'numbers').pieces.map(piece => piece.text).join(''), '162 anos');
    const args = [process.execPath, cli, 'read-translation', '--project', project, ...target, ...verse, '--variations', 'numbers', '--mode', mode];
    const quote = value => `'${value.replace(/'/g, "'\\''")}'`;
    const env = { ...process.env };
    delete env.NO_COLOR;
    const terminal = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env });
    assert.equal(terminal.status, 0, terminal.stderr);
    assert.match(terminal.stdout, /\x1b\[38;2;/);
    assert.match(terminal.stdout.replace(/\x1b\[[\d;]*m/g, ''), /Custom translation: 162 anos/);
  }
  assert.equal(translationText(...target, ...verse, '--variations', 'numbers', '--variation-mode', 'merge'),
    'cento (1) e sessenta (6) e dois (2) anos');
});

test('edits translation spans and variation overrides with validated scripture options', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json');
  const id = success('add-variations', 'CLI variation', ...target);
  const scripture = JSON.parse(success('list-scriptures', ...target, ...verse))[1];
  assert.equal(scripture.value, '1-ראשית');
  success('clean-translation', ...target, ...verse);
  success('set-translation', 'Alpha beta', ...target, ...verse);
  success('set-translation-size', ...target, ...verse, '--span', '0', '--size', '5');
  success('set-translation-scripture', ...target, ...verse, '--span', '0', '--scripture', scripture.value);
  success('set-translation-word-of-god', ...target, ...verse, '--span', '0');
  success('set-variation-value', 'Omega', ...target, ...verse, '--span', '0', '--variation', id);
  success('rename-variation', 'Renamed', ...target, '--variation', id);
  const spans = JSON.parse(success('list-translation-spans', ...target, ...verse));
  assert.deepEqual(spans[0], { span: 0, text: 'Alpha', size: 5, scripture: scripture.value, isWordOfGod: true });
  assert.equal(translationText(...target, ...verse, '--variations', id), 'Omega beta');
  assert.equal(translationText(...target, ...verse, '--variations', id, '--variation-mode', 'merge'), 'Alpha (Omega) beta');
  assert.deepEqual(JSON.parse(success('list-variation-suggestions', ...target, ...verse, '--span', '0', '--variation', id)), ['Omega']);
  const lines = JSON.parse(success('read-all-translations', ...target, ...verse));
  assert.equal(lines.find(line => line.id === id).pieces.map(piece => piece.text).join(''), 'Omega beta');
  assert.equal(lines.find(line => line.id === id).pieces[0].color, 2);
  const snapshot = fs.readFileSync(file, 'utf8');
  for (const args of [
    ['set-translation-size', ...target, ...verse, '--span', '0', '--size', '9999'],
    ['set-translation-scripture', ...target, ...verse, '--span', '0', '--scripture', '999-unknown'],
    ['set-translation-word-of-god', ...target, ...verse, '--span', '999'],
    ['set-variation-value', 'x', ...target, ...verse, '--span', '0', '--variation', 'unknown']
  ]) assert.notEqual(run(...args).status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), snapshot);
  success('remove-variation-value', ...target, ...verse, '--span', '0', '--variation', id);
  success('remove-translation-word-of-god', ...target, ...verse, '--span', '0');
  success('set-translation-scripture', ...target, ...verse, '--span', '0', '--scripture', 'none');
  assert.equal(translationText(...target, ...verse, '--variations', id), 'Alpha beta');
  const edited = JSON.parse(fs.readFileSync(file, 'utf8')).chapters[0].verses[0];
  assert.equal(edited.metadata[0].isWordOfGod, undefined);
  assert.equal(edited.metadata[0].value, '');
  success('remove-translation-span', ...target, ...verse, '--span', '0');
  const removed = JSON.parse(fs.readFileSync(file, 'utf8')).chapters[0].verses[0];
  assert.equal(removed.text, 'Alpha beta');
  assert.deepEqual(removed.metadata, []);
});

test('stores, lists and removes independent variation suggestions', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json');
  const id = success('add-variations', 'Suggestion test', ...target);
  const variation = ['--variation', id];
  const scripture = JSON.parse(success('list-scriptures', ...target, ...verse))[1];
  const source = scripture.value.replace(/^\d+-/, '');
  success('clean-translation', ...target, ...verse);
  success('set-translation', 'Alpha', ...target, ...verse);
  success('set-translation-size', ...target, ...verse, '--span', '0', '--size', '5');
  success('set-translation-scripture', ...target, ...verse, '--span', '0', '--scripture', scripture.value);
  success('add-variation-suggestion', source, 'First', ...target, ...variation);
  success('add-variation-suggestion', source, 'Second', ...target, ...variation);
  success('set-variation-value', 'Third', ...target, ...verse, '--span', '0', ...variation);
  success('remove-variation-value', ...target, ...verse, '--span', '0', ...variation);
  assert.deepEqual(JSON.parse(success('list-variation-suggestions', ...target, ...verse, '--span', '0', ...variation)),
    ['First', 'Second', 'Third']);
  assert.deepEqual(JSON.parse(success('list-registered-variation-suggestions', ...target, ...variation)),
    ['First', 'Second', 'Third'].map(value => ({ source, value })));
  const snapshot = fs.readFileSync(file, 'utf8');
  assert.notEqual(run('add-variation-suggestion', source, 'First', ...target, ...variation).status, 0);
  assert.notEqual(run('remove-variation-suggestion', source, 'Missing', ...target, ...variation).status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), snapshot);
  success('remove-variation-suggestion', source, 'First', ...target, ...variation);
  assert.deepEqual(JSON.parse(success('list-variation-suggestions', ...target, ...verse, '--span', '0', ...variation)),
    ['Second', 'Third']);
});

test('derives translation using lexical service and retains variation definitions', () => {
  const lexical = JSON.parse(success('read-lexical', ...target, ...verse));
  const id = success('add-variations', 'preserved', ...target);
  const derived = JSON.parse(success('derivate-translation-from-lexical', ...target, ...verse));
  assert.equal(derived.text, lexical.map(item => item.lexical.value).join(' ').replace(/ {2,}/g, ' '));
  assert.deepEqual(derived.metadata.map(item => item.size), lexical.map(item => item.lexical.value.length));
  assert.equal(derived.metadata[1].value, '1-ראשית');
  assert.ok(JSON.parse(success('list-variations', ...target)).some(item => item.id === id));
});

test('derivation preserves the editor sizes for segments with empty lexical values', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.lexical = {};
  fs.writeFileSync(file, JSON.stringify(metadata));
  const lexical = JSON.parse(success('read-lexical', ...target, ...verse));
  const derived = JSON.parse(success('derivate-translation-from-lexical', ...target, ...verse));
  assert.deepEqual(derived.metadata.map(item => item.size), lexical.map(item => item.lexical.value.length));
  assert.ok(derived.metadata.some(item => item.size === 0));
});

test('translation display emits matching terminal colors and honors NO_COLOR', () => {
  const quote = value => `'${value.replace(/'/g, "'\\''")}'`;
  const args = [process.execPath, cli, 'read-all-translations', '--project', project, ...target, ...verse];
  const env = { ...process.env };
  delete env.NO_COLOR;
  const result = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\x1b\[38;2;[\d;]+m/);
  const plain = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env: { ...env, NO_COLOR: '1' } });
  assert.equal(plain.status, 0, plain.stderr);
  assert.doesNotMatch(plain.stdout, /\x1b\[38;2;/);
});

test('selected translation displays original and combined variations in both color modes', () => {
  const first = '1389d4a7-688a-473d-89bb-372656f9a73b';
  const second = 'fc5ca031-196a-4f7e-aca5-808369ed3b93';
  const options = [...target, ...verse, '--variations', `${first},${second}`];
  const lines = JSON.parse(success('read-translation', ...options));
  assert.deepEqual(lines.map(line => line.id), ['original', 'custom']);
  const all = JSON.parse(success('read-all-translations', ...target, ...verse));
  assert.deepEqual(lines[0], all[0]);
  assert.equal(lines[1].pieces.map(piece => piece.text).join(''), 'No princípio criou Elohim AZ os céus e AZ a terra.');
  assert.equal(lines[1].pieces[3].color, lines[0].pieces.filter(piece => piece.color)[3].color);
  const god = JSON.parse(success('read-translation', ...options, '--mode', 'wordOfGod'));
  const allGod = JSON.parse(success('read-all-translations', ...target, ...verse, '--mode', 'wordOfGod'));
  assert.deepEqual(god[0], allGod[0]);
  assert.deepEqual(god[1].pieces.map(piece => piece.wordOfGod), allGod[1].pieces.map(piece => piece.wordOfGod));
  const quote = value => `'${value.replace(/'/g, "'\\''")}'`;
  const env = { ...process.env };
  delete env.NO_COLOR;
  for (const [mode, ansi] of [['prismatic', /\x1b\[38;2;[\d;]+m/], ['wordOfGod', /\x1b\[38;2;255;0;0m/]]) {
    const args = [process.execPath, cli, 'read-translation', '--project', project, ...options, '--mode', mode];
    const terminal = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env });
    assert.equal(terminal.status, 0, terminal.stderr);
    assert.match(terminal.stdout, /hebrew-stuttgartensia:/);
    assert.match(terminal.stdout, /Custom translation:/);
    assert.match(terminal.stdout, ansi);
    assert.match(terminal.stdout, /Elohim/);
    const plain = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env: { ...env, NO_COLOR: '1' } });
    assert.equal(plain.status, 0, plain.stderr);
    assert.doesNotMatch(plain.stdout, /\x1b\[38;2;/);
  }
  assert.notEqual(run('read-translation', ...options, '--mode', 'invalid').status, 0);
  assert.notEqual(run('read-translation', ...options, '--variation-mode', 'invalid').status, 0);
});

test('Word of God display uses original marks, whole-word inheritance and translation overrides for every variation', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json');
  const book = JSON.parse(fs.readFileSync(file, 'utf8'));
  book.variations = { choice: { name: 'Choice' } };
  book.chapters[0].verses[0] = {
    verse: 1, text: 'linked editorial plain',
    metadata: [
      { size: 6, value: '1-ראשית' },
      { size: 9, value: '', isWordOfGod: true },
      { size: 5, value: '' }
    ],
    variations: { choice: { 0: { value: 'variant' }, 1: { value: 'supplied' }, 2: { value: 'unmarked' } } }
  };
  fs.writeFileSync(file, JSON.stringify(book));
  success('clean-word-of-god', ...target, ...verse);
  success('set-word-of-god', ...target, ...verse, '--segments', '0');
  const lines = JSON.parse(success('read-all-translations', ...target, ...verse, '--mode', 'wordOfGod'));
  const original = lines.find(line => line.id === 'original').pieces.filter(piece => piece.text.trim());
  assert.equal(original[0].wordOfGod, true);
  assert.equal(original[1].wordOfGod, false);
  assert.deepEqual(lines.find(line => line.id === 'custom').pieces.map(piece => piece.wordOfGod), [true, true, false]);
  assert.deepEqual(lines.find(line => line.id === 'choice').pieces.map(piece => piece.wordOfGod), [true, true, false]);
  assert.equal(lines.find(line => line.id === 'choice').pieces[1].text, 'supplied ');
  const quote = value => `'${value.replace(/'/g, "'\\''")}'`;
  const args = [process.execPath, cli, 'read-all-translations', '--project', project, ...target, ...verse, '--mode', 'wordOfGod'];
  const env = { ...process.env };
  delete env.NO_COLOR;
  const terminal = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env });
  assert.equal(terminal.status, 0, terminal.stderr);
  assert.match(terminal.stdout, /\x1b\[38;2;255;0;0mlinked\x1b\[0m \x1b\[38;2;255;0;0meditorial\x1b\[0m plain/);
  assert.match(terminal.stdout, /\x1b\[38;2;255;0;0msupplied\x1b\[0m unmarked/);
  assert.doesNotMatch(terminal.stdout, /\x1b\[38;2;236;106;0m/);
  const plain = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env: { ...env, NO_COLOR: '1' } });
  assert.equal(plain.status, 0, plain.stderr);
  assert.doesNotMatch(plain.stdout, /\x1b\[38;2;/);
  assert.notEqual(run('read-all-translations', ...target, ...verse, '--mode', 'invalid').status, 0);
  assert.deepEqual(JSON.parse(success('read-all-translations', ...target, ...verse)),
    JSON.parse(success('read-all-translations', ...target, ...verse, '--mode', 'prismatic')));
});

test('Word of God follows related-source mappings and preserves explicit marks on unmapped spans', () => {
  const greek = ['--target', 'greek-septuagint', '--book', 'GEN'];
  const translationFile = path.join(project, 'targets/greek-septuagint-custom-portuguese-translation/GEN.json');
  fs.mkdirSync(path.dirname(translationFile), { recursive: true });
  fs.writeFileSync(translationFile, JSON.stringify({
    variations: { choice: { name: 'Choice' } },
    chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'inherited direct no',
      metadata: [{ size: 9, value: '0-any' }, { size: 6, value: '', isWordOfGod: true }, { size: 2, value: '1-any' }],
      variations: { choice: { 0: { value: 'changed' } } } }] }]
  }));
  const interlinearFile = path.join(project, 'targets/greek-septuagint-hebrew-stuttgartensia-interlinear/GEN.json');
  fs.writeFileSync(interlinearFile, JSON.stringify({ 'hebrew-stuttgartensia': { chapters: [
    { chapter: 1, origin: 1, verses: [{ verse: 1, originVerse: 1, words: [{ originIndex: 1 }] }] }
  ] } }));
  success('clean-word-of-god', ...target, ...verse);
  success('set-word-of-god', ...target, ...verse, '--segments', '0');
  const lines = JSON.parse(success('read-all-translations', ...greek, ...verse, '--mode', 'wordOfGod'));
  assert.equal(lines[0].pieces[0].wordOfGod, true);
  assert.deepEqual(lines[1].pieces.map(piece => piece.wordOfGod), [true, true, false]);
  assert.deepEqual(lines[2].pieces.map(piece => piece.wordOfGod), [true, true, false]);
  assert.equal(lines[2].pieces[0].text, 'changed ');
});

test('Word of God traverses multiple interlinear levels and mapped verse references', () => {
  for (const [source, text, verseNumber] of [
    ['hebrew-stuttgartensia', 'אב גד', 2],
    ['greek-septuagint', 'α β', 2],
    ['geez-mashafa-qeddus', 'ወ ምድር', 1]
  ]) {
    const file = path.join(project, 'sources', source, 'GEN.json');
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    data.chapters = [{ chapter: 1, verses: [{ verse: verseNumber, text }] }];
    fs.writeFileSync(file, JSON.stringify(data));
  }
  for (const name of ['hebrew-stuttgartensia-portuguese-metadata', 'greek-septuagint-custom-portuguese-metadata', 'geez-mashafa-qeddus-custom-portuguese-metadata']) {
    const file = path.join(project, 'targets', name, 'GEN.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ chapters: [], patterns: { distinct: {}, prefix: [], suffix: [], lexeme: [] }, lexical: {} }));
  }
  success('set-word-of-god', ...target, '--chapter', '1', '--verse', '2', '--segments', '0');
  success('set-word-of-god', '--target', 'greek-septuagint', '--book', 'GEN', '--chapter', '1', '--verse', '2', '--segments', '1');
  const mappings = [
    ['greek-septuagint-hebrew-stuttgartensia-interlinear', 'hebrew-stuttgartensia', 2, 2],
    ['geez-mashafa-qeddus-greek-septuagint-hebrew-stuttgartensia-interlinear', 'greek-septuagint', 1, 2]
  ];
  for (const [name, origin, currentVerse, originVerse] of mappings) {
    const file = path.join(project, 'targets', name, 'GEN.json');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify({ [origin]: { chapters: [{ chapter: 1, origin: 1, verses: [
      { verse: currentVerse, originVerse, words: [{ originIndex: 0 }, { originIndex: 1 }] }
    ] }] } }));
  }
  const file = path.join(project, 'targets/geez-mashafa-qeddus-custom-portuguese-translation/GEN.json');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ variations: {}, chapters: [{ chapter: 1, verses: [
    { verse: 1, text: 'one two', metadata: [{ size: 3, value: '0-x' }, { size: 3, value: '1-y' }], variations: {} }
  ] }] }));
  const lines = JSON.parse(success('read-all-translations', '--target', 'geez-mashafa-qeddus', '--origin', 'greek-septuagint', '--book', 'GEN', ...verse, '--mode', 'wordOfGod'));
  assert.deepEqual(lines[0].pieces.filter(piece => piece.text.trim()).map(piece => piece.wordOfGod), [true, true]);
  assert.deepEqual(lines[1].pieces.map(piece => piece.wordOfGod), [true, true]);
  const configPath = path.join(project, 'viewer-mapped.json');
  for (const [source, index, expected] of [
    ['hebrew-stuttgartensia', 0, [true, false]],
    ['greek-septuagint', 1, [false, true]],
    ['geez-mashafa-qeddus', 0, [true, false]]
  ]) {
    fs.writeFileSync(configPath, JSON.stringify({ underlines: [{
      kind: 'original', book: 'GEN', chapter: 1, verse: 2, source,
      start: 0, end: 1, label: 'x', associations: [`${source}:GEN:1:2:${index}`]
    }] }));
    const marked = JSON.parse(success('read-all-translations', '--target', 'geez-mashafa-qeddus',
      '--origin', 'greek-septuagint', '--book', 'GEN', ...verse, '--viewer-config', configPath));
    assert.deepEqual(marked[0].pieces.filter(piece => piece.text.trim()).map(piece => piece.underlined), expected);
    assert.deepEqual(marked[1].pieces.filter(piece => piece.text.trim()).map(piece => piece.underlined), expected);
  }
  assert.notEqual(run('read-all-translations', '--target', 'geez-mashafa-qeddus', '--book', 'GEN', ...verse, '--mode', 'wordOfGod').status, 0);
});

test('translation display follows interlinear origin colors and leaves unmapped segments uncolored', () => {
  const translationFile = path.join(project, 'targets/greek-septuagint-custom-portuguese-translation/GEN.json');
  fs.mkdirSync(path.dirname(translationFile), { recursive: true });
  fs.writeFileSync(translationFile, JSON.stringify({
    variations: { choice: { name: 'Choice' } },
    chapters: [{ chapter: 1, verses: [{ verse: 1, text: 'one two', metadata: [
      { size: 3, value: '0-any' }, { size: 3, value: '1-any' }
    ], variations: { choice: { 0: { value: 'first' } } } }] }]
  }));
  const interlinearFile = path.join(project, 'targets/greek-septuagint-hebrew-stuttgartensia-interlinear/GEN.json');
  fs.writeFileSync(interlinearFile, JSON.stringify({ 'hebrew-stuttgartensia': { chapters: [
    { chapter: 1, origin: 1, verses: [{ verse: 1, originVerse: 1, words: [{ originIndex: 5 }] }] }
  ] } }));
  const args = ['--target', 'greek-septuagint', '--book', 'GEN', ...verse];
  const lines = JSON.parse(success('read-all-translations', ...args));
  assert.equal(lines.find(line => line.id === 'original').pieces[0].color, 6);
  const custom = lines.find(line => line.id === 'custom').pieces;
  assert.deepEqual(custom.map(piece => piece.color), [6, 0]);
  assert.equal(lines.find(line => line.id === 'choice').pieces[0].text, 'first ');
});

test('lists project resources and resolves project directory', () => {
  const books = JSON.parse(success('list-books'));
  assert.deepEqual(books[0], { key: 'GEN', name: 'Gênesis' });
  assert.ok(JSON.parse(success('list-sources')).includes('hebrew-stuttgartensia'));
  const targets = JSON.parse(success('list-targets', '--project', project));
  assert.ok(targets.metadata.includes('hebrew-stuttgartensia-portuguese-metadata'));
  assert.ok(targets.translation.includes('hebrew-stuttgartensia-custom-portuguese-translation'));
  assert.ok(targets.interlinear.includes('greek-septuagint-hebrew-stuttgartensia-interlinear'));
});

test('reads original metadata, interlinear and editor lexical segmentation', () => {
  const metadata = JSON.parse(success('read-metadata', ...target, ...verse));
  assert.equal(metadata['3-אלהים'].isWordOfGod, true);
  const explicit = JSON.parse(success('read-metadata', '--target', 'hebrew-stuttgartensia-portuguese-metadata', '--book', 'GEN', ...verse));
  assert.deepEqual(explicit, metadata);
  const interlinear = JSON.parse(success('read-interlinear', '--target', 'greek-septuagint-hebrew-stuttgartensia-interlinear', '--book', 'GEN', ...verse));
  assert.equal(interlinear['hebrew-stuttgartensia'][0].verse, 1);
  const lexical = JSON.parse(success('read-lexical', ...target, ...verse));
  assert.deepEqual(lexical.slice(0, 3).map(item => [item.word, item.morpheme, item.lexical.value]), [
    ['בְּ', 'prefix', 'em|no(a)'], ['רֵאשִׁ֖ית', 'root', 'princípio'], ['בָּרָ֣א', 'root', 'criar']
  ]);
});

test('lists and navigates pending lexical occurrences using editor lexical rules', () => {
  const sourceFile = path.join(project, 'sources/geez-mashafa-qeddus/GEN.json');
  const sourceBook = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  sourceBook.chapters = [{ chapter: 1, verses: sourceBook.chapters[0].verses.slice(0, 4) }];
  fs.writeFileSync(sourceFile, JSON.stringify(sourceBook));
  const args = ['--target', 'geez-mashafa-qeddus', '--book', 'GEN', '--chapter', '1'];
  const list = JSON.parse(success('list-pending-lexicals', ...args));
  const expected = sourceBook.chapters[0].verses.flatMap(verse =>
    JSON.parse(success('read-lexical', ...args, '--verse', String(verse.verse)))
      .filter(segment => !segment.lexical.value.trim())
      .map(segment => [verse.verse, segment.index, segment.word, segment.morpheme, segment.lexical.config])
  );
  assert.deepEqual(list.map(item => [item.verse, item.segmentIndex, item.segment, item.morpheme, item.lexicalRule]), expected);
  assert.ok(list.some(item => item.verse === 2 && item.segment === 'ጽልመ'));
  assert.ok(list.some(item => item.verse === 4 && item.segment === 'ጽልመ'));
  const next = JSON.parse(success('next-pending-lexical', ...args));
  assert.equal(next.position, 1);
  assert.equal(next.total, list.length);
  assert.deepEqual(next.item, list[0]);
  const previous = JSON.parse(success('previous-pending-lexical', ...args));
  assert.deepEqual(previous.item, list.at(-1));
  assert.equal(previous.wrapped, false);
  const after = JSON.parse(success('next-pending-lexical', ...args, '--verse', String(list[0].verse), '--segment', String(list[0].segmentIndex)));
  assert.deepEqual(after.item, list[1]);
  const wrapped = JSON.parse(success('next-pending-lexical', ...args, '--verse', String(list.at(-1).verse), '--segment', String(list.at(-1).segmentIndex)));
  assert.equal(wrapped.wrapped, true);
  assert.deepEqual(wrapped.item, list[0]);
  success('set-lexical', list[0].key, list[0].lexicalRule, 'filled', ...args.slice(0, 4));
  const afterFilled = JSON.parse(success('next-pending-lexical', ...args, '--verse', String(list[0].verse), '--segment', String(list[0].segmentIndex)));
  assert.deepEqual(afterFilled.item.segment, list[1].segment);
  assert.notEqual(run('next-pending-lexical', ...args, '--verse', '2').status, 0);
  assert.notEqual(run('next-pending-lexical', ...args, '--verse', '2', '--segment', '9999').status, 0);
  assert.notEqual(run('list-pending-lexicals', ...args.slice(0, 4), '--chapter', '999').status, 0);
});

test('empty chapter pending list and whitespace-only lexical values', () => {
  const sourceFile = path.join(project, 'sources/hebrew-stuttgartensia/GEN.json');
  const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  source.chapters = [{ chapter: 1, verses: [{ verse: 1, text: 'בָּרָ֣א' }] }];
  fs.writeFileSync(sourceFile, JSON.stringify(source));
  const args = [...target, '--chapter', '1'];
  const read = JSON.parse(success('read-lexical', ...args, '--verse', '1'));
  for (const segment of read) success('set-lexical', segment.word, segment.lexical.config, 'filled', ...target);
  assert.deepEqual(JSON.parse(success('list-pending-lexicals', ...args)), []);
  assert.deepEqual(JSON.parse(success('next-pending-lexical', ...args)), { total: 0, position: 0, wrapped: false, item: null });
  success('set-lexical', read[0].word, read[0].lexical.config, '  ', ...target);
  const pending = JSON.parse(success('list-pending-lexicals', ...args));
  assert.equal(pending[0].segment, read[0].word);
});

test('counts pending occurrences in every chapter using the chapter navigation rules', () => {
  const sourceFile = path.join(project, 'sources/hebrew-stuttgartensia/GEN.json');
  const metadataFile = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  source.chapters = [
    { chapter: 1, verses: [{ verse: 1, text: 'בְּרֵאשִׁית בְּרֵאשִׁית' }] },
    { chapter: 3, verses: [{ verse: 1, text: 'בְּרֵאשִׁית' }] },
    { chapter: 7, verses: [] }
  ];
  fs.writeFileSync(sourceFile, JSON.stringify(source));
  const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
  metadata.lexical['ב'] = { value: '  ' };
  fs.writeFileSync(metadataFile, JSON.stringify(metadata));
  const before = fs.readFileSync(metadataFile, 'utf8');
  const counts = JSON.parse(success('count-pending-lexicals', ...target));
  assert.deepEqual(counts, source.chapters.map(chapter => ({
    chapter: chapter.chapter,
    pending: JSON.parse(success('list-pending-lexicals', ...target, '--chapter', String(chapter.chapter))).length
  })));
  assert.ok(counts[0].pending > counts[1].pending);
  assert.equal(counts[2].pending, 0);
  assert.equal(fs.readFileSync(metadataFile, 'utf8'), before);
  success('set-lexical', 'ב', 'root', 'in', ...target);
  const updated = JSON.parse(success('count-pending-lexicals', ...target));
  assert.ok(updated[0].pending < counts[0].pending);
  assert.ok(updated[1].pending < counts[1].pending);
  assert.notEqual(run('count-pending-lexicals', ...target, '--chapter', '1').status, 0);
  assert.notEqual(run('count-pending-lexicals', '--target', 'missing', '--book', 'GEN').status, 0);
  assert.match(success('help', 'count-pending-lexicals'), /--target VALUE --book VALUE/);
});

test('navigates pending occurrences using the shared chapter calculation', () => {
  const sourceFile = path.join(project, 'sources/hebrew-stuttgartensia/GEN.json');
  const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
  source.chapters = [{ chapter: 1, verses: [{ verse: 1, text: 'אבג אבג' }] }];
  fs.writeFileSync(sourceFile, JSON.stringify(source));
  const args = [...target, '--chapter', '1'];
  const list = JSON.parse(success('list-pending-lexicals', ...args));
  assert.equal(list.length, 2);
  assert.equal(JSON.parse(success('count-pending-lexicals', ...target))[0].pending, list.length);
  assert.deepEqual(JSON.parse(success('next-pending-lexical', ...args)).item, list[0]);
  assert.deepEqual(JSON.parse(success('previous-pending-lexical', ...args)).item, list[1]);
  const next = JSON.parse(success('next-pending-lexical', ...args, '--verse', '1', '--segment', String(list[1].segmentIndex)));
  assert.equal(next.wrapped, true);
  assert.deepEqual(next.item, list[0]);
});

test('pending lexical rule follows the editor fallback for prefix segments', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.lexical['ב'] = { value: '   ' };
  fs.writeFileSync(file, JSON.stringify(metadata));
  const pending = JSON.parse(success('list-pending-lexicals', ...target, '--chapter', '1'));
  const entry = pending.find(item => item.verse === 1 && item.segmentIndex === 0);
  assert.equal(entry.key, 'ב');
  assert.equal(entry.morpheme, 'prefix');
  assert.equal(entry.lexicalRule, 'root');
  success('set-lexical', entry.key, entry.lexicalRule, 'in', ...target);
  assert.ok(!JSON.parse(success('list-pending-lexicals', ...target, '--chapter', '1')).some(item => item.verse === 1 && item.segmentIndex === 0));
});

test('renders list commands as tables on a terminal and preserves redirected JSON', () => {
  const quote = value => `'${value.replace(/'/g, "'\\''")}'`;
  for (const [command, options, headers] of [
    ['list-books', [], ['KEY', 'NAME']],
    ['list-sources', [], ['SOURCE']],
    ['list-targets', [], ['TYPE', 'TARGET']],
    ['list-patterns', target, ['TYPE', 'PATTERN']],
    ['list-lexicals', target, ['KEY', 'ROOT', 'PREFIX', 'SUFFIX']],
    ['list-variations', target, ['ID', 'NAME']],
    ['list-pending-lexicals', ['--target', 'geez-mashafa-qeddus', '--book', 'GEN', '--chapter', '1'], ['VERSE', 'SEGMENT', 'MORPHEME']],
    ['count-pending-lexicals', target, ['CHAPTER', 'PENDING']]
  ]) {
    const args = [process.execPath, cli, command, '--project', project, ...options];
    const terminal = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8' });
    assert.equal(terminal.status, 0, terminal.stderr);
    for (const header of headers) assert.ok(terminal.stdout.includes(header), `${command}: ${header}`);
    assert.match(terminal.stdout, /-{2,}/);
    assert.doesNotThrow(() => JSON.parse(success(command, ...options)));
  }
});

test('colors lexical values and displays empty lexical values without a morpheme', () => {
  const quote = value => `'${value.replace(/'/g, "'\\''")}'`;
  const args = [process.execPath, cli, 'read-lexical', '--project', project, '--target', 'geez-mashafa-qeddus', '--book', 'GEN', '--chapter', '1', '--verse', '2'];
  const env = { ...process.env };
  delete env.NO_COLOR;
  const result = spawnSync('script', ['-q', '-e', '-c', args.map(quote).join(' '), '/dev/null'], { encoding: 'utf8', env });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /\x1b\[38;2;[\d;]+mወ\x1b\[0m\t\x1b\[38;2;[\d;]+me\x1b\[0m\tprefix/);
  assert.match(result.stdout, /\x1b\[38;2;[\d;]+mጽልመ\x1b\[0m\t<empty>\r?\n/);
});

test('marks and clears selected segments and existing serialized verse metadata', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const initial = JSON.parse(fs.readFileSync(file, 'utf8'));
  initial.chapters[0].verses[0].metadata['3-אלהים'].extra = 'preserve';
  fs.writeFileSync(file, JSON.stringify(initial));
  success('set-word-of-god', ...target, ...verse, '--segments', '0,1');
  let metadata = JSON.parse(success('read-metadata', ...target, ...verse));
  assert.equal(metadata['0-ב'].isWordOfGod, true);
  assert.equal(metadata['1-ראשית'].isWordOfGod, true);
  assert.equal(metadata['3-אלהים'].extra, 'preserve');
  const snapshot = fs.readFileSync(file, 'utf8');
  assert.notEqual(run('set-word-of-god', ...target, ...verse, '--segments', '0,9999').status, 0);
  assert.equal(fs.readFileSync(file, 'utf8'), snapshot);
  success('remove-word-of-god', ...target, ...verse, '--segments', '0,3');
  metadata = JSON.parse(success('read-metadata', ...target, ...verse));
  assert.equal(metadata['0-ב'].isWordOfGod, undefined);
  assert.equal(metadata['3-אלהים'].extra, 'preserve');
  assert.equal(metadata['1-ראשית'].isWordOfGod, true);
  success('clean-word-of-god', ...target, ...verse);
  metadata = JSON.parse(success('read-metadata', ...target, ...verse));
  assert.equal(metadata['1-ראשית'].isWordOfGod, undefined);
  assert.equal(metadata['3-אלהים'].extra, 'preserve');
});

test('clears verse lexical entries using normalized keys', () => {
  assert.equal(JSON.parse(success('get-lexical', 'ברא', ...target)).value, 'criar');
  success('clean-verse-lexical', ...target, ...verse);
  assert.notEqual(run('get-lexical', 'ברא', ...target).status, 0);
});

test('clears one interlinear origin and verse', () => {
  const args = ['--target', 'greek-septuagint-hebrew-stuttgartensia-interlinear', '--book', 'GEN'];
  const source = ['--origin', 'hebrew-stuttgartensia', '--chapter', '1', '--verse', '2'];
  const before = JSON.parse(success('read-interlinear', ...args, '--chapter', '1', '--verse', '2'));
  assert.ok(before['hebrew-stuttgartensia'][0].words.length);
  success('clean-interlinear', ...args, ...source);
  assert.deepEqual(JSON.parse(success('read-interlinear', ...args, '--chapter', '1', '--verse', '2'))['hebrew-stuttgartensia'][0].words, []);
});

test('clears translation links, verse variation overrides and translation independently', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json');
  const id = '1389d4a7-688a-473d-89bb-372656f9a73b';
  success('clean-translation-variation', ...target, ...verse, '--variations', id);
  let book = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(book.variations[id]);
  assert.deepEqual(book.chapters[0].verses[0].variations[id], {});
  assert.ok(book.chapters[0].verses[0].variations['4e5f9b02-385c-4192-bde4-1b5739dc797c']['4']);
  success('clean-translation-interlinear', ...target, ...verse);
  book = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(book.chapters[0].verses[0].metadata.every(item => item.value === ''));
  assert.ok(book.chapters[0].verses[0].text);
  success('clean-translation', ...target, ...verse);
  book = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(book.chapters[0].verses[0].text, '');
  assert.deepEqual(book.chapters[0].verses[0].metadata, []);
  assert.deepEqual(book.chapters[0].verses[0].variations, {});
});

test('finds sparse numeric metadata verses by their identifiers', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.chapters = [{ chapter: 1, verses: [{ verse: 2, metadata: { marked: { isWordOfGod: true } } }] }];
  fs.writeFileSync(file, JSON.stringify(metadata));
  assert.deepEqual(JSON.parse(success('read-metadata', ...target, ...verse)), {});
  assert.equal(JSON.parse(success('read-metadata', ...target, '--chapter', '1', '--verse', '2')).marked.isWordOfGod, true);
});

test('combines variations, persists additions and removes verse overrides', () => {
  const one = '1389d4a7-688a-473d-89bb-372656f9a73b';
  const two = '4e5f9b02-385c-4192-bde4-1b5739dc797c';
  assert.equal(translationText(...target, ...verse), 'No princípio criou Divos AZ os céus e AZ a terra.');
  assert.equal(translationText(...target, ...verse, '--variations', `${one},${two}`), 'No princípio criou Deus ➜ os céus e ➜ a terra.');
  const transliteration = 'fc5ca031-196a-4f7e-aca5-808369ed3b93';
  assert.equal(translationText(...target, ...verse, '--variations', `${one},${transliteration}`), 'No princípio criou Elohim AZ os céus e AZ a terra.');
  assert.equal(translationText(...target, ...verse, '--variations', `${transliteration},${one}`), 'No princípio criou Deus AZ os céus e AZ a terra.');
  assert.ok(JSON.parse(success('list-variations', ...target)).some(item => item.id === one));
  const id = success('add-variations', 'My variation', ...target);
  assert.match(id, /^[\da-f-]{36}$/);
  assert.ok(JSON.parse(success('list-variations', ...target)).some(item => item.id === id && item.name === 'My variation'));
  assert.deepEqual(JSON.parse(success('remove-variations', ...target, '--variations', `${one},${id}`)).removed, [one, id]);
  const saved = JSON.parse(fs.readFileSync(path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json')));
  assert.equal(saved.variations[one], undefined);
  assert.equal(saved.chapters[0].verses[0].variations[one], undefined);
  assert.ok(saved.variations[two]);
});

test('open passes the absolute project path to the GUI without Node mode', async () => {
  const executable = path.join(project, 'fake-gui');
  const capture = path.join(project, 'opened');
  fs.writeFileSync(executable, '#!/bin/sh\nprintf "%s\\n%s\\n" "$1" "${ELECTRON_RUN_AS_NODE-unset}" > "$CAPTURE"\n', { mode: 0o755 });
  const result = spawnSync(process.execPath, [cli, 'open'], {
    cwd: project,
    encoding: 'utf8',
    env: { ...process.env, SCRIPTURES_INSPECTOR_GUI: executable, ELECTRON_RUN_AS_NODE: '1', CAPTURE: capture }
  });
  assert.equal(result.status, 0, result.stderr);
  for (let i = 0; i < 50 && !fs.existsSync(capture); i++) await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(fs.readFileSync(capture, 'utf8').trim().split('\n'), [path.join(project, 'index.xenoglosproj'), 'unset']);
});

test('si package alias runs the same launcher and rejects an existing conflicting file', () => {
  const app = path.join(project, 'app');
  const resources = path.join(app, 'resources');
  const bin = path.join(project, 'bin');
  fs.mkdirSync(resources, { recursive: true });
  fs.mkdirSync(bin);
  fs.copyFileSync(path.join(root, 'packaging/linux/scriptures-inspector'), path.join(resources, 'scriptures-inspector'));
  fs.chmodSync(path.join(resources, 'scriptures-inspector'), 0o755);
  fs.writeFileSync(path.join(app, 'Scriptures Inspector'), '#!/bin/sh\nshift\nexec "$NODE" "$CLI" "$@"\n', { mode: 0o755 });
  fs.symlinkSync(path.join(resources, 'scriptures-inspector'), path.join(bin, 'scriptures-inspector'));
  const install = fs.readFileSync(path.join(root, 'packaging/debian/postinst'), 'utf8')
    .split('\nmime_dir=')[0].replaceAll('/usr/bin/si', path.join(bin, 'si'));
  assert.equal(spawnSync('sh', ['-c', install]).status, 0);
  const env = { ...process.env, NODE: process.execPath, CLI: cli };
  const long = spawnSync(path.join(bin, 'scriptures-inspector'), ['list-books'], { cwd: project, env, encoding: 'utf8' });
  const short = spawnSync(path.join(bin, 'si'), ['list-books'], { cwd: project, env, encoding: 'utf8' });
  assert.equal(short.status, 0, short.stderr);
  assert.equal(short.stdout, long.stdout);
  fs.unlinkSync(path.join(bin, 'si'));
  fs.writeFileSync(path.join(bin, 'si'), 'keep');
  const conflict = spawnSync('sh', ['-c', install], { encoding: 'utf8' });
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /already exists/);
  assert.equal(fs.readFileSync(path.join(bin, 'si'), 'utf8'), 'keep');
});

test('patterns and lexicals use normalization and persist changes', () => {
  success('set-pattern', 'בָּרָ֣א', 'lexeme', ...target);
  assert.ok(JSON.parse(success('list-patterns', ...target)).lexeme.includes('ברא'));
  success('remove-pattern', 'בָּרָ֣א', 'lexeme', ...target);
  assert.ok(!JSON.parse(success('list-patterns', ...target)).lexeme.includes('ברא'));
  success('set-lexical', 'בָּרָ֣א', 'root', 'create', ...target);
  success('set-lexical', 'בָּרָ֣א', 'prefix', 'prefix value', ...target);
  assert.equal(JSON.parse(success('get-lexical', 'ברא', ...target)).value, 'create');
  assert.equal(JSON.parse(success('list-lexicals', ...target))['ברא'].prefix, 'prefix value');
  success('remove-lexical', 'ברא', 'root', ...target);
  assert.equal(JSON.parse(success('get-lexical', 'ברא', ...target)).value, 'prefix value');
  success('remove-lexical', 'ברא', 'prefix', ...target);
  assert.equal(JSON.parse(success('get-lexical', 'ברא', ...target)).prefix, undefined);
});

test('distinct patterns segment only their configured Hebrew word in CLI output', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.patterns.prefix = metadata.patterns.prefix.filter(pattern => pattern !== 'א');
  metadata.patterns.distinct = {};
  fs.writeFileSync(file, JSON.stringify(metadata));

  success('set-distinct-pattern', 'אֵחָבֵֽא', 'prefix', 'א', ...target);
  const patterns = JSON.parse(success('list-patterns', ...target));
  assert.deepEqual(patterns.distinct, { segment: { 'אחבא': { prefix: 'א' } } });

  const segments = JSON.parse(success('read-lexical', ...target, '--chapter', '3', '--verse', '10'));
  assert.ok(segments.some(segment => segment.word === 'אֵ' && segment.morpheme === 'prefix'));
  assert.ok(segments.some(segment => segment.word === 'חָבֵֽא' && segment.morpheme === 'root'));

  success('remove-distinct-pattern', 'אֵחָבֵֽא', 'prefix', ...target);
  assert.deepEqual(JSON.parse(success('list-patterns', ...target)).distinct, {});

  success('set-distinct-pattern', 'וָאֵחָבֵֽא׃', 'prefix', 'וָאֵ', '--scope', 'word', ...target);
  assert.deepEqual(JSON.parse(success('list-patterns', ...target)).distinct, {
    word: { 'ואחבא׃': { prefix: 'וא' } }
  });
  const wordSegments = JSON.parse(success('read-lexical', ...target, '--chapter', '3', '--verse', '10'));
  assert.ok(wordSegments.some(segment => segment.word === 'וָאֵ' && segment.morpheme === 'prefix'));
  success('remove-distinct-pattern', 'ואחבא׃', 'prefix', '--scope', 'word', ...target);
  assert.deepEqual(JSON.parse(success('list-patterns', ...target)).distinct, {});
});

test('contextual patterns honor normalization configuration and reject conflicting legacy keys', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const configFile = path.join(project, 'index.xenoglosproj');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.patterns.distinct = {};
  fs.writeFileSync(file, JSON.stringify(metadata));
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  delete config.normalization.hebrew;
  fs.writeFileSync(configFile, JSON.stringify(config));
  success('set-distinct-pattern', 'לָהֶ֜ם', 'suffix', 'ם', '--scope', 'word', ...target);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).patterns.distinct, {
    word: { 'לָהֶ֜ם': { suffix: 'ם' } }
  });

  config.normalization.hebrew = ['demassoretify'];
  fs.writeFileSync(configFile, JSON.stringify(config));
  success('set-distinct-pattern', 'לָהֶ֜ם', 'prefix', 'לָ', '--scope', 'word', ...target);
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')).patterns.distinct, {
    word: { 'להם': { prefix: 'ל', suffix: 'ם' } }
  });

  const conflicted = JSON.parse(fs.readFileSync(file, 'utf8'));
  conflicted.patterns.distinct.word['לָהֶ֜ם'] = { prefix: 'לה' };
  fs.writeFileSync(file, JSON.stringify(conflicted));
  const before = fs.readFileSync(file, 'utf8');
  const result = run('set-distinct-pattern', 'לָהֶ֜ם', 'suffix', 'ם', '--scope', 'word', ...target);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Conflicting normalized distinct patterns/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
});

test('nested contextual rules split the real Geʽez and Hebrew examples and can be removed', () => {
  const geez = ['--target', 'geez-mashafa-qeddus', '--book', 'GEN'];
  const read = (args, chapter, number) => JSON.parse(success('read-lexical', ...args,
    '--chapter', String(chapter), '--verse', String(number)));
  const sequence = (segments, words) => {
    const index = segments.findIndex((_, i) => words.every((word, j) => segments[i + j]?.word === word));
    assert.notEqual(index, -1, `Missing ${words.join(' + ')}`);
    return segments.slice(index, index + words.length);
  };
  const geezSegments = sequence(read(geez, 3, 1), ['ወ', 'ት', 'ቤ', 'ላ']);
  assert.deepEqual(geezSegments.map(item => item.morpheme), ['prefix', 'prefix', 'root', 'suffix']);
  assert.deepEqual(geezSegments.map(item => item.lexical.value), ['e', 'ele|ela', 'dizer', 'a ela']);

  const hebrewSegments = sequence(read(target, 2, 21), ['מִ', 'צַּלְעֹ', 'תָ֔', 'יו']);
  assert.deepEqual(hebrewSegments.map(item => item.morpheme), ['prefix', 'root', 'suffix', 'suffix']);
  assert.deepEqual(hebrewSegments.map(item => item.lexical.value), ['de|desde', 'costela', '(a)s', '-vos|seu|dele|nosso']);
  success('remove-distinct-pattern', 'צַּלְעֹתָ֔', 'suffix', ...target);
  assert.ok(!read(target, 2, 21).some(item => item.word === 'תָ֔'));
  success('set-distinct-pattern', 'צַּלְעֹתָ֔', 'suffix', 'ת', ...target);
  sequence(read(target, 2, 21), ['מִ', 'צַּלְעֹ', 'תָ֔', 'יו']);
});

test('contextual prefixes override shorter global prefixes after another prefix', () => {
  const args = ['--target', 'geez-mashafa-qeddus', '--book', 'GEN'];
  const file = path.join(project, 'sources/geez-mashafa-qeddus/GEN.json');
  const source = JSON.parse(fs.readFileSync(file, 'utf8'));
  source.chapters[0].verses.find(item => item.verse === 9).text = 'ለይትጋባእ ለይትሐወስ';
  fs.writeFileSync(file, JSON.stringify(source));
  const read = () => JSON.parse(success('read-lexical', ...args, '--chapter', '1', '--verse', '9'));
  const unaffected = read().filter(item => item.word.includes('ሐወስ')).map(item => item.word);
  success('set-distinct-pattern', 'ይትጋባእ', 'prefix', 'ይት', ...args);
  const segments = read();
  assert.deepEqual(segments.slice(0, 3).map(item => [item.word, item.morpheme]),
    [['ለ', 'prefix'], ['ይት', 'prefix'], ['ጋባእ', 'root']]);
  assert.deepEqual(segments.filter(item => item.word.includes('ሐወስ')).map(item => item.word), unaffected);
  success('remove-distinct-pattern', 'ይትጋባእ', 'prefix', ...args);
  assert.ok(!read().some(item => item.word === 'ይት'));
  success('set-distinct-pattern', 'ይትሐወስ', 'prefix', 'ይት', ...args);
  const verse20 = JSON.parse(success('read-lexical', ...args, '--chapter', '1', '--verse', '20'));
  const index = verse20.findIndex((item, i) => item.word === 'ዘ' && verse20[i + 1]?.word === 'ይት');
  assert.notEqual(index, -1);
  assert.equal(verse20[index + 1].morpheme, 'prefix');
});

test('a contextual Hebrew prefix can extend across existing segments', () => {
  const args = ['--target', 'hebrew-stuttgartensia', '--book', 'GEN'];
  const read = () => JSON.parse(success('read-lexical', ...args, '--chapter', '3', '--verse', '8'));
  success('set-distinct-pattern', 'יִּתְחַבֵּ֨א', 'prefix', 'יִּתְ', ...args);
  const segments = read();
  const index = segments.findIndex((item, i) => item.word === 'וַ' && segments[i + 1]?.word === 'יִּתְ');
  assert.notEqual(index, -1);
  assert.deepEqual(segments.slice(index, index + 3).map(item => [item.word, item.morpheme]), [
    ['וַ', 'prefix'], ['יִּתְ', 'prefix'], ['חַבֵּ֨א', 'root']
  ]);
});

test('preserves the Geʽez lexeme alongside an overlapping segment-specific suffix', () => {
  const file = path.join(project, 'targets/geez-mashafa-qeddus-custom-portuguese-metadata/GEN.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.patterns = {
    prefix: ['ወ'], suffix: [], lexeme: ['ሀበ', 'ወሀበ'],
    distinct: { segment: { 'ሀበቶ': { suffix: 'ቶ' } } }
  };
  metadata.lexical['ወ'] = { prefix: 'e' };
  metadata.lexical['ወሀበ'] = { value: 'comeu' };
  metadata.lexical['ቶ'] = { suffix: 'para ele' };
  fs.writeFileSync(file, JSON.stringify(metadata));
  const segments = JSON.parse(success('read-lexical', '--target', 'geez-mashafa-qeddus', '--book', 'GEN',
    '--chapter', '3', '--verse', '6'));
  const index = segments.findIndex((item, i) => item.word === 'ወ' && segments[i + 1]?.word === 'ወሀበ');
  assert.notEqual(index, -1);
  assert.deepEqual(segments.slice(index, index + 3).map(item =>
    [item.word, item.morpheme, item.lexical.value]), [
    ['ወ', 'prefix', 'e'], ['ወሀበ', 'root', 'comeu'], ['ቶ', 'suffix', 'para ele']
  ]);
});

test('internal lexemes remain intact with contextual affixes in Hebrew, Samaritan and Geʽez', () => {
  const cases = [
    { source: 'hebrew-stuttgartensia', target: 'hebrew-stuttgartensia-portuguese-metadata',
      chapter: 2, verse: 4, word: 'בְּהִבָּֽרְאָ֑ם', lexeme: 'הברא', suffix: 'ם',
      prefix: ['ב', 'ה'], expected: [['בְּ', 'prefix'], ['הִבָּֽרְאָ֑', 'root'], ['ם', 'suffix']] },
    { source: 'hebrew-stuttgartensia', target: 'hebrew-stuttgartensia-portuguese-metadata',
      chapter: 2, verse: 22, word: 'וַיְבִאֶ֖הָ', lexeme: 'בא', suffix: 'ה',
      prefix: ['ו', 'י', 'ב'], expected: [['וַ', 'prefix'], ['יְ', 'prefix'], ['בִאֶ֖', 'root'], ['הָ', 'suffix']] },
    { source: 'samaritan-pentateuch', target: 'samaritan-pentateuch-custom-portuguese-metadata',
      chapter: 2, verse: 22, word: 'WJBJ>H', lexeme: 'BJ>', suffix: 'H',
      prefix: ['W', 'J', 'B'], expected: [['W', 'prefix'], ['J', 'prefix'], ['BJ>', 'root'], ['H', 'suffix']] },
    { source: 'geez-mashafa-qeddus', target: 'geez-mashafa-qeddus-custom-portuguese-metadata',
      chapter: 3, verse: 6, word: 'ወወሀበቶ', lexeme: 'ወሀበ', suffix: 'ቶ',
      prefix: ['ወ'], expected: [['ወ', 'prefix'], ['ወሀበ', 'root'], ['ቶ', 'suffix']] }
  ];
  for (const example of cases) {
    const sourceFile = path.join(project, 'sources', example.source, 'GEN.json');
    const source = JSON.parse(fs.readFileSync(sourceFile, 'utf8'));
    source.chapters.find(item => item.chapter === example.chapter).verses
      .find(item => item.verse === example.verse).text = example.word;
    fs.writeFileSync(sourceFile, JSON.stringify(source));
    const metadataFile = path.join(project, 'targets', example.target, 'GEN.json');
    const metadata = JSON.parse(fs.readFileSync(metadataFile, 'utf8'));
    metadata.patterns = { distinct: {}, prefix: example.prefix, suffix: [], lexeme: [] };
    fs.writeFileSync(metadataFile, JSON.stringify(metadata));
    const args = ['--target', example.source, '--book', 'GEN'];
    const read = () => JSON.parse(success('read-lexical', ...args, '--chapter', String(example.chapter),
      '--verse', String(example.verse))).map(item => [item.word, item.morpheme]);
    success('set-pattern', example.lexeme, 'lexeme', ...args);
    if (example.source === 'geez-mashafa-qeddus') {
      assert.deepEqual(read(), [['ወ', 'prefix'], ['ወሀበ', 'root'], ['ቶ', 'root']]);
    }
    success('set-distinct-pattern', example.word, 'suffix', example.suffix, '--scope', 'word', ...args);
    assert.deepEqual(read(), example.expected, `${example.source} ${example.word}`);
    success('remove-pattern', example.lexeme, 'lexeme', ...args);
    assert.notDeepEqual(read(), example.expected, `removing lexeme ${example.lexeme}`);
    success('set-pattern', example.lexeme, 'lexeme', ...args);
    assert.deepEqual(read(), example.expected);
  }
});

test('migrates legacy segment and word patterns when metadata is saved', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  const metadata = JSON.parse(fs.readFileSync(file, 'utf8'));
  metadata.patterns.distinct = { 'אֵחָבֵֽא': { prefix: 'א' } };
  metadata.patterns.wordDistinct = { 'לָהֶ֜ם': { suffix: 'ם' } };
  metadata.patterns.prefix = metadata.patterns.prefix.filter(pattern => pattern !== 'א');
  fs.writeFileSync(file, JSON.stringify(metadata));

  const listed = JSON.parse(success('list-patterns', ...target));
  assert.deepEqual(listed.distinct, {
    segment: { 'אֵחָבֵֽא': { prefix: 'א' } },
    word: { 'לָהֶ֜ם': { suffix: 'ם' } }
  });
  assert.equal(listed.wordDistinct, undefined);
  const segments = JSON.parse(success('read-lexical', ...target, '--chapter', '3', '--verse', '10'));
  assert.ok(segments.some(segment => segment.word === 'אֵ' && segment.morpheme === 'prefix'));
  success('set-pattern', 'בדיקה', 'prefix', ...target);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8')).patterns;
  assert.deepEqual(saved.distinct, listed.distinct);
  assert.equal(saved.wordDistinct, undefined);
});

test('clean-unused-lexical applies the shared editor rule to the entire book', () => {
  success('set-lexical', 'UNUSEDTEST', 'root', 'unused', ...target);
  const removed = JSON.parse(success('clean-unused-lexical', ...target)).removed;
  assert.ok(removed.includes('UNUSEDTEST'));
  assert.ok(!removed.includes('ברא'));
  assert.notEqual(run('get-lexical', 'UNUSEDTEST', ...target).status, 0);
});

test('reports invalid input and malformed targets without modifying data', () => {
  const translationFile = path.join(project, 'targets/hebrew-stuttgartensia-custom-portuguese-translation/GEN.json');
  const before = fs.readFileSync(translationFile, 'utf8');
  assert.notEqual(run('remove-variations', ...target, '--variations', '1389d4a7-688a-473d-89bb-372656f9a73b,unknown').status, 0);
  assert.equal(fs.readFileSync(translationFile, 'utf8'), before);
  for (const args of [
    ['read-translation', ...target, ...verse, '--variations', 'unknown'],
    ['remove-variations', ...target, '--variations', 'unknown'],
    ['set-pattern', 'foo', 'invalid', ...target],
    ['set-lexical', 'foo', 'invalid', 'bar', ...target],
    ['read-lexical', ...target, '--chapter', '0', '--verse', '1'],
    ['list-books', '--verse', '1'],
    ['list-books', '--book', '../bad'],
    ['not-a-command']
  ]) {
    const result = run(...args);
    assert.notEqual(result.status, 0, args.join(' '));
    assert.match(result.stderr, /scriptures-inspector:/);
  }
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  fs.writeFileSync(file, '{broken');
  const result = run('list-patterns', ...target);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Invalid JSON/);
  assert.equal(fs.readFileSync(file, 'utf8'), '{broken');
});

test('creates missing targets and preserves existing file permissions', () => {
  const file = path.join(project, 'targets/hebrew-stuttgartensia-portuguese-metadata/GEN.json');
  fs.unlinkSync(file);
  assert.deepEqual(JSON.parse(success('list-patterns', ...target)), { distinct: {}, prefix: [], suffix: [], lexeme: [] });
  success('set-lexical', 'ברא', 'root', 'create', ...target);
  fs.chmodSync(file, 0o640);
  success('set-lexical', 'ברא', 'root', 'new value', ...target);
  assert.equal(fs.statSync(file).mode & 0o777, 0o640);
});
