import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'

const outputDirectory = path.resolve('dist')
const indexPath = path.join(outputDirectory, 'index.html')
const indexHtml = await readFile(indexPath)

// GitHub Pages serves index.html from directories, but does not provide
// rewrite rules. These copies make the app routes directly addressable
// at /homework, /news, /diary, /admin and /account without hash fragments.
for (const route of ['homework', 'news', 'diary', 'admin', 'account']) {
  const routeDirectory = path.join(outputDirectory, route)
  await mkdir(routeDirectory, { recursive: true })
  await writeFile(path.join(routeDirectory, 'index.html'), indexHtml)
}

// Keep a client-side fallback for unknown paths. Known routes above are
// served as normal directory index pages and do not rely on this fallback.
await writeFile(path.join(outputDirectory, '404.html'), indexHtml)
