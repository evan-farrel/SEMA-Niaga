const express = require('express');
const { execFile } = require('child_process');
const path = require('path');

const router = express.Router();
const REPO_DIR = path.join(__dirname, '..');

const STATUS_LABELS = {
  M: 'Modified',
  A: 'Added',
  D: 'Deleted',
  R: 'Renamed',
  C: 'Copied',
  U: 'Updated (Unmerged)',
  '??': 'Untracked',
};

function runGit(args) {
  return new Promise((resolve, reject) => {
    execFile('git', args, { cwd: REPO_DIR, timeout: 10000 }, (err, stdout, stderr) => {
      if (err) {
        const msg = stderr && stderr.trim() ? stderr.trim() : err.message;
        return reject(new Error(msg));
      }
      resolve(stdout.replace(/\r\n/g, '\n').trimEnd());
    });
  });
}

function sanitizeRepoPath(targetPath) {
  if (!targetPath || typeof targetPath !== 'string') return null;
  const cleaned = targetPath.trim();
  if (!cleaned || cleaned.startsWith('-') || path.isAbsolute(cleaned)) {
    return null;
  }
  const resolved = path.resolve(REPO_DIR, cleaned);
  if (!resolved.startsWith(REPO_DIR + path.sep) && resolved !== REPO_DIR) {
    return null;
  }
  return cleaned;
}

function parseStatusLine(line) {
  const rawCode = line.slice(0, 2);
  const code = rawCode === '??' ? '??' : rawCode.trim() || 'M';
  const file = line.slice(3).trim();
  const labelKey = code === '??' ? '??' : code[0];

  return {
    code,
    indexStatus: rawCode[0] === ' ' ? null : rawCode[0],
    workTreeStatus: rawCode[1] === ' ' ? null : rawCode[1],
    statusLabel: STATUS_LABELS[labelKey] || 'Changed',
    file,
  };
}

router.get('/status', async (req, res) => {
  try {
    const [statusOut, branch] = await Promise.all([
      runGit(['status', '--short']),
      runGit(['rev-parse', '--abbrev-ref', 'HEAD']),
    ]);

    const changes = statusOut
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map(parseStatusLine);

    res.json({
      ok: true,
      branch,
      clean: changes.length === 0,
      totalChanges: changes.length,
      changes,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/log', async (req, res) => {
  try {
    const limit = Math.max(1, Math.min(50, Number(req.query.limit) || 15));
    const format = '%H%x1f%h%x1f%an%x1f%ae%x1f%aI%x1f%ar%x1f%s%x1e';
    const logOut = await runGit(['log', `-n`, String(limit), `--pretty=format:${format}`]);

    const commits = logOut
      .split('\x1e')
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const [hash, shortHash, author, email, date, relativeTime, message] = entry.split('\x1f');
        return { hash, shortHash, author, email, date, relativeTime, message };
      });

    res.json({ ok: true, count: commits.length, commits });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/branches', async (req, res) => {
  try {
    const out = await runGit([
      'for-each-ref',
      '--format=%(HEAD)%1f%(refname:short)%1f%(objectname:short)%1f%(subject)',
      'refs/heads',
    ]);

    const branches = out
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => {
        const [headFlag, name, commit, subject] = line.split('\x1f');
        return {
          name,
          current: headFlag === '*',
          lastCommit: commit,
          subject,
        };
      });

    res.json({ ok: true, total: branches.length, branches });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/diff', async (req, res) => {
  try {
    const fileParam = req.query.file ? sanitizeRepoPath(String(req.query.file)) : null;
    if (req.query.file && !fileParam) {
      return res.status(400).json({ ok: false, error: 'Path file tidak valid.' });
    }

    const statArgs = fileParam ? ['diff', '--stat', '--', fileParam] : ['diff', '--stat'];
    const patchArgs = fileParam ? ['diff', '--', fileParam] : ['diff'];

    const [stat, patch] = await Promise.all([runGit(statArgs), runGit(patchArgs)]);
    res.json({
      ok: true,
      file: fileParam || 'ALL',
      stat: stat || 'Tidak ada perubahan unstaged.',
      patch: patch || '',
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/remotes', async (req, res) => {
  try {
    const out = await runGit(['remote', '-v']);
    const remotes = out
      .split('\n')
      .filter((line) => line.trim() !== '')
      .map((line) => {
        const match = line.match(/^(\S+)\s+(\S+)\s+\((\w+)\)$/);
        return match ? { name: match[1], url: match[2], type: match[3] } : { raw: line };
      });
    res.json({ ok: true, remotes });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/tags', async (req, res) => {
  try {
    const out = await runGit(['tag', '--sort=-creatordate']);
    const tags = out.split('\n').map((t) => t.trim()).filter(Boolean);
    res.json({ ok: true, count: tags.length, tags });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.get('/summary', async (req, res) => {
  try {
    const [branch, totalCommitsStr, statusOut, lastCommit] = await Promise.all([
      runGit(['rev-parse', '--abbrev-ref', 'HEAD']),
      runGit(['rev-list', '--count', 'HEAD']),
      runGit(['status', '--short']),
      runGit(['log', '-1', '--pretty=format:%h - %s (%an, %ar)']),
    ]);

    const dirtyCount = statusOut.split('\n').filter((line) => line.trim() !== '').length;

    res.json({
      ok: true,
      branch,
      totalCommits: Number(totalCommitsStr) || 0,
      dirtyFiles: dirtyCount,
      clean: dirtyCount === 0,
      lastCommit,
    });
  } catch (err) {
    res.status(500).json({ ok: false, error: err.message });
  }
});

router.post('/commit', async (req, res) => {
  try {
    const message = String(req.body?.message || '').trim();
    const files = Array.isArray(req.body?.files) ? req.body.files : [];

    if (!message || message.length < 3 || message.length > 200) {
      return res.status(400).json({
        ok: false,
        error: 'Pesan commit wajib diisi (3-200 karakter).',
      });
    }

    if (files.length > 0) {
      const safeFiles = files.map((f) => sanitizeRepoPath(String(f))).filter(Boolean);
      if (safeFiles.length !== files.length) {
        return res.status(400).json({ ok: false, error: 'Terdapat path file yang tidak valid.' });
      }
      await runGit(['add', '--', ...safeFiles]);
    } else {
      await runGit(['add', '-A']);
    }

    const commitOut = await runGit(['commit', '-m', message]);
    const headHash = await runGit(['rev-parse', '--short', 'HEAD']);

    res.json({
      ok: true,
      commitHash: headHash,
      message,
      output: commitOut,
    });
  } catch (err) {
    res.status(400).json({ ok: false, error: err.message });
  }
});

module.exports = router;
