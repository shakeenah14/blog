const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'dev-secret';
const DB_PATH = path.join(__dirname, 'data', 'blog-data.json');

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

function ensureDbFile() {
  const dir = path.dirname(DB_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  if (!fs.existsSync(DB_PATH)) {
    fs.writeFileSync(DB_PATH, JSON.stringify({ users: [], posts: [], comments: [] }, null, 2));
  }
}

function loadDb() {
  ensureDbFile();
  return JSON.parse(fs.readFileSync(DB_PATH, 'utf8'));
}

function saveDb(db) {
  ensureDbFile();
  fs.writeFileSync(DB_PATH, JSON.stringify(db, null, 2));
}

function createToken(user) {
  return jwt.sign({ id: user.id, username: user.username }, JWT_SECRET, { expiresIn: '1h' });
}

function authMiddleware(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid token' });
  }
}

function formatPost(post, db) {
  const author = db.users.find((user) => user.id === post.authorId);
  const comments = db.comments
    .filter((comment) => comment.postId === post.id)
    .map((comment) => {
      const commentAuthor = db.users.find((user) => user.id === comment.authorId);
      return {
        id: comment.id,
        content: comment.content,
        authorName: commentAuthor ? commentAuthor.username : 'Unknown',
        createdAt: comment.createdAt
      };
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  return {
    id: post.id,
    title: post.title,
    content: post.content,
    authorId: post.authorId,
    authorName: author ? author.username : 'Unknown',
    createdAt: post.createdAt,
    comments
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/api/register', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password || password.length < 6) {
    return res.status(400).json({ error: 'Username and password (6+ chars) are required' });
  }

  const db = loadDb();
  const existing = db.users.find((user) => user.username.toLowerCase() === username.toLowerCase());

  if (existing) {
    return res.status(409).json({ error: 'Username already exists' });
  }

  const user = {
    id: `user-${Date.now()}`,
    username,
    passwordHash: bcrypt.hashSync(password, 10)
  };

  db.users.push(user);
  saveDb(db);

  res.status(201).json({ id: user.id, username: user.username });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required' });
  }

  const db = loadDb();
  const user = db.users.find((entry) => entry.username.toLowerCase() === username.toLowerCase());

  if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  res.json({ token: createToken(user) });
});

app.get('/api/posts', (_req, res) => {
  const db = loadDb();
  const posts = db.posts
    .slice()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((post) => formatPost(post, db));

  res.json(posts);
});

app.post('/api/posts', authMiddleware, (req, res) => {
  const { title, content } = req.body;

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  const db = loadDb();
  const post = {
    id: `post-${Date.now()}`,
    title,
    content,
    authorId: req.user.id,
    createdAt: new Date().toISOString()
  };

  db.posts.push(post);
  saveDb(db);

  res.status(201).json(formatPost(post, db));
});

app.put('/api/posts/:id', authMiddleware, (req, res) => {
  const { title, content } = req.body;
  const db = loadDb();
  const post = db.posts.find((entry) => entry.id === req.params.id);

  if (!post) {
    return res.status(404).json({ error: 'Post not found' });
  }

  if (post.authorId !== req.user.id) {
    return res.status(403).json({ error: 'You can only edit your own posts' });
  }

  if (!title || !content) {
    return res.status(400).json({ error: 'Title and content are required' });
  }

  post.title = title;
  post.content = content;
  saveDb(db);

  res.json(formatPost(post, db));
});

app.delete('/api/posts/:id', authMiddleware, (req, res) => {
  const db = loadDb();
  const postIndex = db.posts.findIndex((entry) => entry.id === req.params.id);

  if (postIndex === -1) {
    return res.status(404).json({ error: 'Post not found' });
  }

  const post = db.posts[postIndex];
  if (post.authorId !== req.user.id) {
    return res.status(403).json({ error: 'You can only delete your own posts' });
  }

  db.posts.splice(postIndex, 1);
  db.comments = db.comments.filter((comment) => comment.postId !== req.params.id);
  saveDb(db);

  res.json({ success: true });
});

app.post('/api/posts/:id/comments', authMiddleware, (req, res) => {
  const { content } = req.body;

  if (!content) {
    return res.status(400).json({ error: 'Comment content is required' });
  }

  const db = loadDb();
  const post = db.posts.find((entry) => entry.id === req.params.id);

  if (!post) {
    return res.status(404).json({ error: 'Post not found' });
  }

  const comment = {
    id: `comment-${Date.now()}`,
    postId: req.params.id,
    authorId: req.user.id,
    content,
    createdAt: new Date().toISOString()
  };

  db.comments.push(comment);
  saveDb(db);

  res.status(201).json({
    id: comment.id,
    content: comment.content,
    authorName: req.user.username,
    createdAt: comment.createdAt
  });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

module.exports = { app, DB_PATH };

if (require.main === module) {
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}
