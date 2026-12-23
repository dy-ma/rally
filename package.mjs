import { readFile, writeFile, copyFile } from 'node:fs/promises'

const notices = await Promise.all(['lucide', '@fontsource-variable/inter'].map(
  name => readFile(`node_modules/${name}/LICENSE`, 'utf8')
))
const path = 'dist/index.html'
await writeFile(path, await readFile(path, 'utf8') + '\n<!--\n' + notices.join('\n') + '\n-->')
await copyFile(path, 'dist/Rally.html')
