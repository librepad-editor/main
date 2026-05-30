import express from 'express';
import cors from 'cors';
import { join } from 'node:path';
import { registerLibrePadApi } from './api.js';
import { registerLibrePadUpload } from './upload-image.js';

const app = express();
const port = Number(process.env.PORT || 8080);
const uploadRoot = process.env.LIBREPAD_UPLOAD_DIR || join(process.cwd(), 'uploads', 'images');

app.use(cors({ origin: true, credentials: true }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads/images', express.static(uploadRoot));

registerLibrePadApi(app);
registerLibrePadUpload(app);

app.listen(port, () => {
  console.log(`LibrePad Node backend listening on http://localhost:${port}`);
});
