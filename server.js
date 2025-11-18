const express = require('express');
const { Command } = require('commander');
const multer = require('multer');
const fs = require('fs');
const path = require('path');
const swaggerUi = require('swagger-ui-express');
const YAML = require('yamljs');

const program = new Command();

program
  .requiredOption('-h, --host <host>', 'Server host')
  .requiredOption('-p, --port <port>', 'Server port')
  .requiredOption('-c, --cache <path>', 'Cache directory path');

program.parse(process.argv);
const options = program.opts();

// Перевірка та створення папки кешу
if (!fs.existsSync(options.cache)) {
  try {
    fs.mkdirSync(options.cache, { recursive: true });
    console.log(`Created cache directory: ${options.cache}`);
  } catch (err) {
    console.error(`Cannot create cache directory: ${err.message}`);
    process.exit(1);
  }
}

const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, options.cache);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({ storage: storage });
const app = express();

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

let inventory = [];

// Swagger
try {
    const swaggerDocument = YAML.load('./swagger.yaml');
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));
} catch (e) {
    console.log('Swagger file not found yet, skipping /docs');
}

// --- Endpoints ---

app.post('/register', upload.single('photo'), (req, res) => {
    const { inventory_name, description } = req.body;
    if (!inventory_name) return res.status(400).send('Bad Request: Inventory name is required');

    const newItem = {
        id: Date.now().toString(),
        name: inventory_name,
        description: description || '',
        photo: req.file ? req.file.filename : null
    };

    inventory.push(newItem);
    res.status(201).send('Created');
});

app.get('/inventory', (req, res) => {
    const result = inventory.map(item => ({
        id: item.id,
        name: item.name,
        description: item.description,
        photo_link: item.photo ? `/inventory/${item.id}/photo` : null
    }));
    res.status(200).json(result);
});

app.get('/inventory/:id', (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item) return res.status(404).send('Not Found');
    res.status(200).json({
        ...item,
        photo_link: item.photo ? `/inventory/${item.id}/photo` : null
    });
});

app.put('/inventory/:id', (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item) return res.status(404).send('Not Found');

    const { name, description } = req.body;
    if (name) item.name = name;
    if (description) item.description = description;

    res.status(200).json(item);
});

app.get('/inventory/:id/photo', (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item || !item.photo) return res.status(404).send('Not Found');

    const filePath = path.join(options.cache, item.photo);
    if (fs.existsSync(filePath)) {
        res.setHeader('Content-Type', 'image/jpeg');
        fs.createReadStream(filePath).pipe(res);
    } else {
        res.status(404).send('Photo file missing on disk');
    }
});

app.put('/inventory/:id/photo', upload.single('photo'), (req, res) => {
    const item = inventory.find(i => i.id === req.params.id);
    if (!item) return res.status(404).send('Not Found');

    if (req.file) {
        item.photo = req.file.filename;
        res.status(200).send('Photo updated');
    } else {
        res.status(400).send('No file uploaded');
    }
});

app.delete('/inventory/:id', (req, res) => {
    const index = inventory.findIndex(i => i.id === req.params.id);
    if (index === -1) return res.status(404).send('Not Found');

    inventory.splice(index, 1);
    res.status(200).send('Deleted');
});

// --- Forms ---
app.get('/RegisterForm.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'RegisterForm.html'));
});

app.get('/SearchForm.html', (req, res) => {
    res.sendFile(path.join(__dirname, 'SearchForm.html'));
});

app.post('/search', (req, res) => {
    const { id, has_photo } = req.body;
    const item = inventory.find(i => i.id === id);

    if (!item) return res.status(404).send('Not Found');

    let responseData = { ...item };
    if (has_photo === 'on' || has_photo === 'true') {
        const link = item.photo ? `/inventory/${item.id}/photo` : 'No photo';
        responseData.description = `${responseData.description} [Photo: ${link}]`;
    }

    res.status(200).json(responseData);
});

app.all(/\/inventory.*/, (req, res) => {
    res.status(405).send('Method not allowed');
});

app.listen(options.port, options.host, () => {
    console.log(`Server running at http://${options.host}:${options.port}`);
    console.log(`Cache directory: ${options.cache}`);
});