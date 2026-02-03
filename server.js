const express = require('express');
const { exec } = require('child_process');
const fs = require('fs');
const https = require('https');
const http = require('http');
const app = express();
app.use(require('cors')());
app.use(express.json());

app.get('/', (req, res) => res.json({ status: 'ok' }));

// Better download with redirect handling
function downloadFile(url, dest) {
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(dest);
    const protocol = url.startsWith('https') ? https : http;
    
    const request = protocol.get(url, { 
      headers: { 'User-Agent': 'Mozilla/5.0' }
    }, (response) => {
      // Handle redirects
      if (response.statusCode >= 300 && response.statusCode < 400 && response.headers.location) {
        file.close();
        fs.unlink(dest, () => {});
        downloadFile(response.headers.location, dest).then(resolve).catch(reject);
        return;
      }
      
      if (response.statusCode !== 200) {
        file.close();
        fs.unlink(dest, () => {});
        reject(new Error(`Download failed: ${response.statusCode}`));
        return;
      }
      
      response.pipe(file);
      file.on('finish', () => { file.close(); resolve(); });
      file.on('error', (err) => { fs.unlink(dest, () => {}); reject(err); });
    });
    
    request.on('error', (err) => {
      file.close();
      fs.unlink(dest, () => {});
      reject(err);
    });
    
    request.setTimeout(60000, () => {
      request.destroy();
      reject(new Error('Download timeout'));
    });
  });
}

app.post('/convert', async (req, res) => {
  const { amrUrl } = req.body;
  if (!amrUrl) return res.status(400).json({ error: 'amrUrl required' });
  
  const ts = Date.now();
  const input = `/tmp/in_${ts}.amr`, output = `/tmp/out_${ts}.mp3`;
  
  try {
    console.log('Downloading:', amrUrl);
    await downloadFile(amrUrl, input);
    
    const stats = fs.statSync(input);
    console.log('Downloaded:', stats.size, 'bytes');
    
    if (stats.size === 0) throw new Error('Downloaded file is empty');
    
    console.log('Converting...');
    await new Promise((resolve, reject) => {
      exec(`ffmpeg -i ${input} -acodec libmp3lame -ab 128k -y ${output}`, (e, stdout, stderr) => {
        if (e) reject(new Error(stderr || e.message));
        else resolve();
      });
    });
    
    res.setHeader('Content-Type', 'audio/mpeg');
    fs.createReadStream(output).pipe(res).on('finish', () => {
      fs.unlink(input, () => {});
      fs.unlink(output, () => {});
    });
  } catch (e) {
    console.error('Error:', e.message);
    fs.unlink(input, () => {});
    fs.unlink(output, () => {});
    res.status(500).json({ error: e.message });
  }
});

app.listen(process.env.PORT || 3001, () => console.log('AMR Converter running'));
