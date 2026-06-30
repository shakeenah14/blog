const test = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('../server');

test('register, login, create post, and add comment', async () => {
  const server = app.listen(0);
  const { port } = server.address();

  try {
    const registerRes = await fetch(`http://127.0.0.1:${port}/api/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'secret123' })
    });
    assert.equal(registerRes.status, 201);

    const loginRes = await fetch(`http://127.0.0.1:${port}/api/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'alice', password: 'secret123' })
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();
    assert.ok(token);

    const postRes = await fetch(`http://127.0.0.1:${port}/api/posts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ title: 'My first post', content: 'Hello from the API' })
    });
    assert.equal(postRes.status, 201);
    const post = await postRes.json();
    assert.equal(post.title, 'My first post');

    const commentRes = await fetch(`http://127.0.0.1:${port}/api/posts/${post.id}/comments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`
      },
      body: JSON.stringify({ content: 'Nice post!' })
    });
    assert.equal(commentRes.status, 201);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
