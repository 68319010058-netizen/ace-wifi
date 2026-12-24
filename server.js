const express = require('express');
const fs = require('fs');
const path = require('path');
const app = express();
const DB = path.join(__dirname, 'users.json');

app.use(express.json());
app.use(express.static('public'));

const getUsers = () => {
    const list = JSON.parse(fs.readFileSync(DB, 'utf8').replace(/^\uFEFF/, ''));
    return list.map(u => ({ role: 'Face', ...u }));
};
const saveUsers = (d) => fs.writeFileSync(DB, JSON.stringify(d, null, 2), 'utf8');

// ล็อกอินเข้า Dashboard (รองรับทั้ง Master Admin 'admin'/'1234' และผู้ใช้ตำแหน่ง Lord หรือ Mask)
app.post('/api/admin-login', (req, res) => {
    const { username, password } = req.body;
    if (username === 'komkon' && password === '18273645') {
        return res.json({ success: true, role: 'Lord', username: 'Master Lord (komkon)' });
    }
    const user = getUsers().find(u => u.username === username && u.password === password);
    if (!user) return res.status(401).json({ success: false, message: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    if (user.status !== 'Active') return res.status(403).json({ success: false, message: 'บัญชีนี้ถูกระงับการใช้งาน' });
    if (user.role === 'Lord' || user.role === 'Mask') {
        return res.json({ success: true, role: user.role, username: user.username });
    }
    return res.status(403).json({ success: false, message: 'ตำแหน่ง Face (ผู้ใช้งานปกติ) ไม่มีสิทธิ์เข้าหน้าจัดการระบบ' });
});

app.post('/api/wifi-login', (req, res) => {
    const users = getUsers();
    const idx = users.findIndex(x => x.username === req.body.username && x.password === req.body.password);
    if (idx === -1) return res.status(401).json({ success: false, message: 'Username หรือ Password ไม่ถูกต้อง' });
    if (users[idx].status !== 'Active') return res.status(403).json({ success: false, message: 'บัญชีถูกระงับการใช้งาน (Inactive)' });

    const now = new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    users[idx].online = true;
    users[idx].loginTime = now;
    saveUsers(users);
    res.json({ success: true, user: users[idx] });
});

app.post('/api/wifi-logout', (req, res) => {
    const users = getUsers();
    const idx = users.findIndex(x => x.username === req.body.username);
    if (idx > -1) { users[idx].online = false; users[idx].loginTime = null; saveUsers(users); }
    res.json({ success: true });
});

app.post('/api/wifi-register', (req, res) => {
    const { username, password, email } = req.body;
    if (!username || !password) return res.status(400).json({ success: false, message: 'กรอกข้อมูลไม่ครบ' });
    const users = getUsers();
    if (users.some(u => u.username === username)) return res.status(409).json({ success: false, message: 'Username นี้ถูกใช้งานแล้ว' });
    const newUser = { id: Date.now(), username, password, email: email || '', role: 'Face', download: '10 Mbps', upload: '10 Mbps', status: 'Active', expire: '2027-06-30', online: false };
    users.unshift(newUser);
    saveUsers(users);
    res.json({ success: true, user: newUser });
});

app.post('/api/wifi-change-password', (req, res) => {
    const { username, oldPassword, newPassword } = req.body;
    if (!username || !oldPassword || !newPassword) return res.status(400).json({ success: false, message: 'กรุณากรอกข้อมูลให้ครบทุกช่อง' });
    const users = getUsers();
    const idx = users.findIndex(u => u.username === username && u.password === oldPassword);
    if (idx === -1) return res.status(401).json({ success: false, message: 'รหัสผ่านเดิมไม่ถูกต้อง' });

    users[idx].password = newPassword.trim();
    saveUsers(users);
    res.json({ success: true });
});

app.get('/api/users', (req, res) => res.json(getUsers()));

// เพิ่มผู้ใช้ใหม่ (เฉพาะ Lord)
app.post('/api/users', (req, res) => {
    const actorRole = req.headers['x-role'] || 'Lord';
    if (actorRole !== 'Lord') return res.status(403).json({ error: 'เฉพาะตำแหน่ง Lord เท่านั้นที่เพิ่มผู้ใช้ได้' });
    const users = getUsers();
    const newUser = { id: Date.now(), online: false, role: 'Face', ...req.body };
    users.unshift(newUser);
    saveUsers(users);
    res.json(newUser);
});

// แก้ไขข้อมูลผู้ใช้ (Lord แก้ได้ทั้งหมด / Mask แก้ได้เฉพาะ Download และ Upload)
app.put('/api/users/:id', (req, res) => {
    const actorRole = req.headers['x-role'] || 'Lord';
    const users = getUsers();
    const i = users.findIndex(u => u.id == req.params.id);
    if (i === -1) return res.status(404).end();

    if (actorRole === 'Mask') {
        users[i].download = req.body.download || users[i].download;
        users[i].upload = req.body.upload || users[i].upload;
    } else if (actorRole === 'Lord') {
        users[i] = { ...users[i], ...req.body };
        if (users[i].status === 'Inactive') { users[i].online = false; users[i].loginTime = null; }
    } else {
        return res.status(403).json({ error: 'ไม่มีสิทธิ์แก้ไขข้อมูล' });
    }
    saveUsers(users);
    res.json(users[i]);
});

// ลบผู้ใช้ (เฉพาะ Lord)
app.post('/api/users/delete', (req, res) => {
    const actorRole = req.headers['x-role'] || 'Lord';
    if (actorRole !== 'Lord') return res.status(403).json({ error: 'เฉพาะตำแหน่ง Lord เท่านั้นที่ลบผู้ใช้ได้' });
    saveUsers(getUsers().filter(u => !req.body.ids.includes(u.id)));
    res.json({ success: true });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log('READY: http://localhost:' + PORT));