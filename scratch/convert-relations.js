import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SRC_DIR = path.join(__dirname, '../src');

function getTsFiles(dir) {
  let results = [];
  const list = fs.readdirSync(dir);
  for (const file of list) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat && stat.isDirectory()) {
      results = results.concat(getTsFiles(fullPath));
    } else if (file.endsWith('.ts')) {
      results.push(fullPath);
    }
  }
  return results;
}

function convertArrayToObject(arr) {
  const result = {};
  for (const item of arr) {
    const cleanItem = item.trim().replace(/['"]/g, '');
    if (!cleanItem) continue;
    
    const parts = cleanItem.split('.');
    let current = result;
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (i === parts.length - 1) {
        if (typeof current[part] !== 'object') {
          current[part] = true;
        }
      } else {
        if (current[part] === undefined || current[part] === true) {
          current[part] = {};
        }
        current = current[part];
      }
    }
  }
  return result;
}

function formatObject(obj, depth = 8) {
  const indent = ' '.repeat(depth);
  const nextIndent = ' '.repeat(depth + 2);
  const entries = Object.entries(obj).map(([key, val]) => {
    if (typeof val === 'object') {
      return `${nextIndent}${key}: ${formatObject(val, depth + 2).trim()}`;
    } else {
      return `${nextIndent}${key}: true`;
    }
  });
  return `{\n${entries.join(',\n')}\n${indent}}`;
}

function processFile(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  
  // Find relations: [ ... ]
  // We match relations: followed by [ then anything until ] followed by optional "as any"
  const regex = /relations:\s*\[([\s\S]*?)\](\s*as\s+any)?/g;
  
  let modified = false;
  const newContent = content.replace(regex, (match, arrayContent, asAny) => {
    // Check if the content inside looks like string literals
    // e.g., 'user', 'replyTo.user' etc.
    const items = arrayContent.split(',').map(item => item.trim()).filter(Boolean);
    
    // Check if all items are quoted strings
    const allQuoted = items.every(item => {
      return (item.startsWith("'") && item.endsWith("'")) || (item.startsWith('"') && item.endsWith('"'));
    });
    
    if (!allQuoted || items.length === 0) {
      // Bypassing if it contains variables or function calls inside relations
      return match;
    }
    
    const obj = convertArrayToObject(items);
    
    // Find the indentation of the line containing "relations:"
    const matchIndex = content.indexOf(match);
    let lineIndent = 6;
    if (matchIndex !== -1) {
      const beforeMatch = content.slice(0, matchIndex);
      const lines = beforeMatch.split('\n');
      const currentLine = lines[lines.length - 1];
      const indentMatch = currentLine.match(/^(\s*)/);
      if (indentMatch) {
        lineIndent = indentMatch[1].length;
      }
    }
    
    const formatted = formatObject(obj, lineIndent);
    modified = true;
    
    return `relations: ${formatted}${asAny || ''}`;
  });
  
  if (modified) {
    fs.writeFileSync(filePath, newContent, 'utf-8');
    console.log(`✅ Processed: ${path.relative(SRC_DIR, filePath)}`);
  }
}

function run() {
  console.log('🚀 Scanning TypeScript source files for relations arrays...');
  const files = getTsFiles(SRC_DIR);
  for (const file of files) {
    processFile(file);
  }
  console.log('🎉 Done converting relations arrays to object syntax!');
}

run();
