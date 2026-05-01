const fs = require('fs');

/**
 * Text Extractor Service
 * Extracts text from PDF and TXT files.
 */

async function extractText(filePath, mimeType) {
  if (mimeType === 'text/plain' || filePath.endsWith('.txt')) {
    const text = fs.readFileSync(filePath, 'utf-8');
    if (text.trim().length < 50) {
      throw new Error('Extracted text is too short. Please upload a text-based document with readable content.');
    }
    return text;
  }

  if (mimeType === 'application/pdf' || filePath.endsWith('.pdf')) {
    const pdfParse = require('pdf-parse');
    const dataBuffer = fs.readFileSync(filePath);
    const data = await pdfParse(dataBuffer);
    if (!data.text || data.text.trim().length < 50) {
      throw new Error('PDF appears to contain little or no extractable text (possibly scanned/image-only).');
    }
    return data.text;
  }

  throw new Error(`Unsupported file type: ${mimeType}`);
}

module.exports = { extractText };
