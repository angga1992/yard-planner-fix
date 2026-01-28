'use client';

import React, { useState } from 'react';
import { useConfig } from '../context/ConfigContext';

const jsonFiles = [
  'master_data.json',
  'plan1.json',
  'world_config.json',
  'yard_inventory.json',
  'yard_plan.json',
];

const ConfigPage = () => {
  const [configMode, setConfigMode] = useState('json');
  const [selectedFile, setSelectedFile] = useState(jsonFiles[0]);
  const [manualConfig, setManualConfig] = useState('');
  const { loadConfigFromFile, setConfigManually, isLoading, error } = useConfig();

  const handleApplyConfig = () => {
    if (configMode === 'json') {
      loadConfigFromFile(selectedFile);
    } else {
      setConfigManually(manualConfig);
    }
  };

  return (
    <div>
      <h1>Halaman Konfigurasi</h1>
      <p>Pilih metode konfigurasi Anda:</p>
      
      <div>
        <label>
          <input
            type="radio"
            name="configMode"
            value="json"
            checked={configMode === 'json'}
            onChange={() => setConfigMode('json')}
          />
          Muat dari File JSON
        </label>
      </div>
      <div>
        <label>
          <input
            type="radio"
            name="configMode"
            value="manual"
            checked={configMode === 'manual'}
            onChange={() => setConfigMode('manual')}
          />
          Konfigurasi Manual
        </label>
      </div>

      <hr style={{ margin: '20px 0' }} />

      {configMode === 'json' && (
        <div>
          <h2>Pilih File Konfigurasi</h2>
          <select 
            value={selectedFile} 
            onChange={(e) => setSelectedFile(e.target.value)}
            style={{ padding: '8px', minWidth: '200px' }}
          >
            {jsonFiles.map((file) => (
              <option key={file} value={file}>
                {file}
              </option>
            ))}
          </select>
        </div>
      )}

      {configMode === 'manual' && (
        <div>
          <h2>Masukkan Konfigurasi Manual</h2>
          <textarea 
            rows={10} 
            style={{ width: '100%', padding: '8px', border: '1px solid #ccc' }}
            placeholder="Masukkan konfigurasi dalam format JSON..."
            value={manualConfig}
            onChange={(e) => setManualConfig(e.target.value)}
          />
        </div>
      )}

      <button 
        style={{ marginTop: '20px', padding: '10px 20px', cursor: 'pointer' }}
        onClick={handleApplyConfig}
        disabled={isLoading}
      >
        {isLoading ? 'Memuat...' : 'Terapkan Konfigurasi'}
      </button>

      {error && <p style={{ color: 'red', marginTop: '10px' }}>Error: {error}</p>}
    </div>
  );
};

export default ConfigPage;

