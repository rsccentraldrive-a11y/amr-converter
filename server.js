const express = require('express');
const { exec } = require('child_process');
const fs = require('fs');
const https = require('https');
const http = require('http');
const app = express();
app.use(require('cors')());
app.use(express.json());

app.get('/', (req, res) => res.json({ status: 'ok' }));

app.post('/convert', async (req, res) => {
  const { amrUrl } = req.body;
  const ts = Date.now();
  const input = `/tmp/in_${ts}.amr`, output = `/tmp/out_${ts}.mp3`;
  try {
    await new Promise((resolve, reject) => {
      const file = fs.createWriteStream(input);
      (amrUrl.startsWith('https') ? https : http).get(amrUrl, r => {
        r.pipe(file);
        file.on('finish', () => { file.close(); resolve(); });
      }).on('error', reject);
    });
    await new Promise((resolve, reject) => {
      exec(`ffmpeg -i ${input} -acodec libmp3lame -ab 128k -y ${output}`, (e, _, stderr) => e ? reject(new Error(stderr)) : resolve());
    });
    res.setHeader('Content-Type', 'audio/mpeg');
    fs.createReadStream(output).pipe(res).on('finish', () => { fs.unlink(input, ()=>{}); fs.unlink(output, ()=>{}); });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.listen(process.env.PORT || 3001);