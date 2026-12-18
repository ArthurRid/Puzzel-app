// Dependency-free local preview for Node 24 when npm ci is unavailable.
// Handles this app's named ES imports/exports and side-effect CSS imports.
// Use npm run build:single for a type-checked, Safari-targeted release.
import { readFileSync, writeFileSync, cpSync, mkdirSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';

const root = fileURLToPath(new URL('../', import.meta.url));
const dest = join(root, 'dist-single');
const dev = process.argv.includes('--dev');
const modules = new Map(), css = new Map();
const read = file => readFileSync(file, 'utf8');

function bundle(file) {
  if (modules.has(file)) {
    if (!modules.get(file)) throw Error('Circular import: ' + file);
    return modules.get(file);
  }
  modules.set(file, null);
  const names = new Set();
  const js = stripTypeScriptTypes(read(file), { mode: 'transform' })
    .replace(/import\.meta\.env\??\.DEV\b/g, String(dev))
    .replace(/^import ['"](.+?\.css)['"];/gm, (_, src) => {
      const path = resolve(dirname(file), src);
      css.set(path, read(path));
      return '';
    })
    .replace(/^import (\w+) from ['"](\.\/art\/\w+\.webp)['"];/gm, (_, name, src) => {
      const target = join(dest, src);
      mkdirSync(dirname(target), { recursive: true });
      cpSync(resolve(dirname(file), src), target);
      return 'const ' + name + ' = ' + JSON.stringify(src) + ';';
    })
    .replace(/^import (\{[^}]*\}) from ['"](\.\.?\/[^'"]+)['"];/gm, (_, imports, src) => {
      const path = resolve(dirname(file), src.endsWith('.ts') ? src : src + '.ts');
      const name = bundle(path);
      return 'const ' + imports.replace(/\s+as\s+/g, ': ') + ' = ' + name + ';';
    })
    .replace(/^export \{([^}]*)\};/gm, (_, list) => {
      for (const name of list.split(',').map(s => s.trim()).filter(Boolean)) names.add(name);
      return '';
    })
    .replace(/^export ((?:async )?(?:function|class|const|let) (\w+))/gm, (_, declaration, name) => {
      names.add(name);
      return declaration;
    });
  const key = '__module' + chunks.length;
  chunks.push(`// ${relative(root, file)}\nconst ${key} = (()=>{\n${js}\nreturn { ${[...names].join(', ')} };\n})();`);
  modules.set(file, key);
  return key;
}

const chunks = [];
bundle(join(root, 'src/main.ts'));
const js = '"use strict";\n' + chunks.join('\n');
new Script(js); // Fail on unsupported module syntax before changing the output.
const entry = '<script type="module" src="/src/main.ts"></script>';
const html = read(join(root, 'index.html'));
if (!html.includes(entry)) throw Error('Entry point has changed');
const styles = [...css.values()].join('\n');
const page = html
  .replace('</head>', () => `<style>\n${styles}\n</style>\n</head>`)
  .replace(entry, () => `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`);
mkdirSync(dest, {recursive:true});
cpSync(join(root, 'public'), dest, {recursive:true});
writeFileSync(join(dest, 'index.html'), page);
console.log(`Built ${modules.size} modules and ${css.size} stylesheets → dist-single/index.html (DEV=${dev})`);
