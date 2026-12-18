'use strict';
// Quick end-to-end check: node smoke-test.js
process.env.PORT = '3999';
process.env.DATA_DIR = require('os').tmpdir() + '/ju-smoke-' + Date.now();
process.env.ADMIN_KEY = 'testkey';
const WebSocket = require('ws');
const { server } = require('./server');
const assert = require('assert');

const tok = c => (c.repeat(20));
function client(token) {
  const ws = new WebSocket('ws://localhost:3999/ws');
  const inbox = [];
  ws.on('message', d => inbox.push(JSON.parse(d)));
  ws.on('open', () => ws.send(JSON.stringify({ t: 'hello', token })));
  return {
    ws, inbox,
    send: o => ws.send(JSON.stringify(o)),
    wait: async (type, ms = 1500) => {
      const end = Date.now() + ms;
      while (Date.now() < end) {
        const i = inbox.findIndex(m => m.t === type);
        if (i >= 0) return inbox.splice(i, 1)[0];
        await new Promise(r => setTimeout(r, 20));
      }
      throw new Error('timeout waiting for ' + type);
    }
  };
}

server.listen(3999, async () => {
  try {
    const a = client(tok('a')), b = client(tok('b')), c = client(tok('c'));
    await a.wait('ready'); await b.wait('ready'); await c.wait('ready');

    a.send({ t: 'find' }); await a.wait('searching');
    b.send({ t: 'find' }); await a.wait('matched'); await b.wait('matched');
    console.log('ok: matched');

    a.send({ t: 'msg', text: 'hello <b>bro</b>' });
    assert.strictEqual((await b.wait('msg')).text, 'hello <b>bro</b>');
    b.send({ t: 'msg', text: 'ভালো আছ?' });
    assert.strictEqual((await a.wait('msg')).text, 'ভালো আছ?');
    console.log('ok: message relay (English + Bangla)');

    a.send({ t: 'typing', on: true });
    assert.strictEqual((await b.wait('typing')).on, true);

    // rate limit: 8 msgs / 10s
    for (let i = 0; i < 12; i++) a.send({ t: 'msg', text: 'spam ' + i });
    await a.wait('slow');
    console.log('ok: rate limit');

    // report + block flow: b reports a, chat ends for both, b re-queues
    b.send({ t: 'report', reason: 'spam' });
    await a.wait('ended');
    assert.strictEqual((await b.wait('reported')).ok, true);
    await b.wait('searching');
    console.log('ok: report ends chat and re-queues reporter');

    // block: c finds, b is searching -> they match; c blocks b
    c.send({ t: 'find' });
    await c.wait('matched'); await b.wait('matched');
    c.send({ t: 'block' });
    await c.wait('blocked'); await b.wait('ended');
    c.send({ t: 'find' }); b.send({ t: 'find' });
    await new Promise(r => setTimeout(r, 400));
    assert(!c.inbox.some(m => m.t === 'matched'), 'blocked users must not match again');
    console.log('ok: block prevents rematch');

    // admin
    const bad = await fetch('http://localhost:3999/admin?key=nope');
    assert.strictEqual(bad.status, 404);
    const good = await fetch('http://localhost:3999/admin?key=testkey');
    const html = await good.text();
    assert(good.status === 200 && html.includes('spam'));
    console.log('ok: admin page shows the report');

    // static
    const idx = await fetch('http://localhost:3999/');
    assert.strictEqual(idx.status, 200);
    const trav = await fetch('http://localhost:3999/..%2fserver.js');
    assert.notStrictEqual(trav.status, 200);
    console.log('ok: static files + traversal blocked');

    console.log('\nALL TESTS PASSED');
    process.exit(0);
  } catch (e) { console.error('FAIL:', e.message); process.exit(1); }
});
