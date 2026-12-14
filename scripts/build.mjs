import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { classSpecs, sourceSpecs } from '../web/rules.mjs';

const project = fileURLToPath(new URL('..', import.meta.url));

export async function loadRules() {
  const chapters = {};
  for (const [id, title, file] of [...sourceSpecs, ...classSpecs.map((spec) => [spec.id, spec.name, spec.file])]) {
    const markdown = await readFile(resolve(project, 'rules', file + '.md'), 'utf8');
    let content = markdown.split(/\r?\n/)
      .filter((line) => !/화염술사|immolator/i.test(line))
      .join('\n');
    if (id === 'gm') {
      content = content.replace(/^\s*- 대표 GM 액션:.*$/m, '');
      content = content.replace(/^### 예시: 잿빛 왕관\n[\s\S]*?(?=^#{2,3} |(?![\s\S]))/m, '');
    }
    chapters[id] = { title, file, content };
  }
  return chapters;
}

async function build() {
  const directory = resolve(project, 'dist');
  const url = process.env.SUPABASE_URL?.trim() ?? '';
  const key = process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  if (Boolean(url) !== Boolean(key)) throw new Error('SUPABASE_URL과 SUPABASE_PUBLISHABLE_KEY를 함께 설정하세요.');
  if (url) {
    const parsed = new URL(url);
    const loopback = ['localhost', '127.0.0.1'].includes(parsed.hostname);
    if ((parsed.protocol !== 'https:' && !(loopback && parsed.protocol === 'http:')) || parsed.origin !== url.replace(/\/$/, '')) {
      throw new Error('SUPABASE_URL에는 Supabase 프로젝트 주소만 입력하세요.');
    }
    if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
      throw new Error('웹에는 Supabase Publishable key(sb_publishable_)만 사용할 수 있습니다.');
    }
  }
  await mkdir(directory, { recursive: true });
  await cp(resolve(project, 'web'), directory, { recursive: true });
  await writeFile(resolve(directory, 'rules.json'), JSON.stringify(await loadRules()), 'utf8');
  await writeFile(resolve(directory, 'config.json'), JSON.stringify({ url, key }), 'utf8');
  await writeFile(resolve(directory, '.nojekyll'), '');
  console.log('GitHub Pages build: dist/');
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await build();
