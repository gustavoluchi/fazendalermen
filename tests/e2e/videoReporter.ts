import fs from 'node:fs'
import path from 'node:path'
import type { FullResult, Reporter, TestCase, TestResult } from '@playwright/test/reporter'

function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

class VideoReporter implements Reporter {
  private readonly videosDir = path.resolve(process.cwd(), 'test-results', 'videos')
  private readonly recorded = new Map<
    string,
    { title: string; status: string; videoPath: string }
  >()

  onTestEnd(test: TestCase, result: TestResult): void {
    const videoAttachment = result.attachments.find(
      (attachment) =>
        attachment.path &&
        (attachment.name === 'video' || attachment.contentType?.startsWith('video/')),
    )

    if (!videoAttachment?.path || !fs.existsSync(videoAttachment.path)) {
      return
    }

    const specName = path
      .basename(test.location.file)
      .replace(/\.e2e\.spec\.[jt]sx?$/, '')
      .replace(/\.spec\.[jt]sx?$/, '')

    const projectName = test.parent.project()?.name
    const projectSuffix =
      projectName && projectName !== 'chromium' ? `-${slugify(projectName)}` : ''
    const slug = `${slugify(test.title) || 'test'}${projectSuffix}`
    const ext = path.extname(videoAttachment.path) || '.webm'
    const targetDir = path.join(this.videosDir, slugify(specName) || 'e2e')
    const targetPath = path.join(targetDir, `${slug}${ext}`)

    fs.mkdirSync(targetDir, { recursive: true })
    fs.copyFileSync(videoAttachment.path, targetPath)

    this.recorded.set(targetPath, {
      title: `${projectName ? `[${projectName}] ` : ''}${specName} › ${test.title}`,
      status: result.status,
      videoPath: targetPath,
    })
  }

  onEnd(_result: FullResult): void {
    if (this.recorded.size === 0) {
      return
    }

    console.log('\nRecorded E2E videos (gitignored):')
    for (const entry of this.recorded.values()) {
      console.log(`  [${entry.status}] ${entry.title}`)
      console.log(`    -> ${entry.videoPath}`)
    }
    console.log('')
  }
}

export default VideoReporter
