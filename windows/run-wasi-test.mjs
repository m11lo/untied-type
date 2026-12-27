import {readFile} from 'node:fs/promises';
import {WASI} from 'node:wasi';

const [, , modulePath, dataPath] = process.argv;
if (!modulePath || !dataPath) throw new Error('Provide the compiled WebAssembly and fixture directory.');

const wasi = new WASI({
  version: 'preview1',
  args: ['engine-test', '/fixtures/flowwrite-dictionary.tsv'],
  preopens: {'/fixtures': dataPath},
  returnOnExit: true,
});

const module = await WebAssembly.compile(await readFile(modulePath));
const instance = await WebAssembly.instantiate(module, wasi.getImportObject());
process.exitCode = wasi.start(instance);
