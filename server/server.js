const express = require('express');
const path = require('path');
const cors = require('cors');
const api = require('./routes/api');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use('/api', api);
// 静态文件：public 在项目根目录，server 在 server 目录
app.use(express.static(path.join(__dirname, '..', 'public')));

// 根路径返回 index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Server running at http://localhost:${PORT}`);
});
