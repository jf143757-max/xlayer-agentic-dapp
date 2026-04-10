const fs = require('fs');
const path = require('path');

const DATA_DIR = path.resolve(__dirname, '../../data');
const DATA_FILE = path.join(DATA_DIR, 'runtime-data.json');

const DEFAULT_STATE = {
  whaleAlerts: [],
  tokenDiscoveries: [],
  gasHistory: [],
  gasPredictions: [],
  aiAnalyses: [],
  agentCommands: [],
  swaps: []
};

class DataStore {
  constructor(filePath = DATA_FILE) {
    this.filePath = filePath;
    this.state = this.load();
  }

  ensureDir() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
  }

  load() {
    try {
      this.ensureDir();
      if (!fs.existsSync(this.filePath)) {
        return { ...DEFAULT_STATE };
      }

      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw);

      return {
        whaleAlerts: Array.isArray(parsed.whaleAlerts) ? parsed.whaleAlerts : [],
        tokenDiscoveries: Array.isArray(parsed.tokenDiscoveries) ? parsed.tokenDiscoveries : [],
        gasHistory: Array.isArray(parsed.gasHistory) ? parsed.gasHistory : [],
        gasPredictions: Array.isArray(parsed.gasPredictions) ? parsed.gasPredictions : [],
        aiAnalyses: Array.isArray(parsed.aiAnalyses) ? parsed.aiAnalyses : [],
        agentCommands: Array.isArray(parsed.agentCommands) ? parsed.agentCommands : [],
        swaps: Array.isArray(parsed.swaps) ? parsed.swaps : []
      };
    } catch {
      return { ...DEFAULT_STATE };
    }
  }

  persist() {
    this.ensureDir();
    fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  append(key, item, maxSize) {
    this.state[key].push(item);
    if (this.state[key].length > maxSize) {
      this.state[key] = this.state[key].slice(-maxSize);
    }
    this.persist();
    return item;
  }

  getSnapshot() {
    return JSON.parse(JSON.stringify(this.state));
  }

  recordWhaleAlert(alert) {
    return this.append('whaleAlerts', alert, 500);
  }

  recordToken(token) {
    return this.append('tokenDiscoveries', token, 500);
  }

  recordGas(entry, prediction) {
    if (entry) {
      this.append('gasHistory', entry, 1000);
    }
    if (prediction) {
      this.append('gasPredictions', prediction, 500);
    }
  }

  recordAnalysis(record) {
    return this.append('aiAnalyses', record, 300);
  }

  recordCommand(record) {
    return this.append('agentCommands', record, 300);
  }

  recordSwap(result) {
    const entry = {
      ...result,
      timestamp: new Date().toISOString()
    };
    return this.append('swaps', entry, 100);
  }
}

module.exports = new DataStore();
