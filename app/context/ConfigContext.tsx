'use client';

import React, { createContext, useState, useContext, ReactNode, useCallback } from 'react';

// Define the shape of the context state
interface ConfigContextType {
  configuration: any;
  loadConfigFromFile: (filename: string) => Promise<void>;
  setConfigManually: (config: any) => void;
  isLoading: boolean;
  error: string | null;
}

// Create the context with a default undefined value
const ConfigContext = createContext<ConfigContextType | undefined>(undefined);

// Create the provider component
export const ConfigProvider = ({ children }: { children: ReactNode }) => {
  const [configuration, setConfiguration] = useState<any>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const loadConfigFromFile = useCallback(async (filename: string) => {
    setIsLoading(true);
    setError(null);
    try {
      const response = await fetch(`/${filename}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch config file: ${response.statusText}`);
      }
      const data = await response.json();
      setConfiguration(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'An unknown error occurred');
      setConfiguration(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const setConfigManually = useCallback((config: any) => {
    setIsLoading(true);
    setError(null);
    try {
      // If the manual input is a string, try to parse it as JSON
      const newConfig = typeof config === 'string' ? JSON.parse(config) : config;
      setConfiguration(newConfig);
    } catch (e) {
      setError('Invalid JSON format for manual configuration.');
      setConfiguration(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  return (
    <ConfigContext.Provider value={{ configuration, loadConfigFromFile, setConfigManually, isLoading, error }}>
      {children}
    </ConfigContext.Provider>
  );
};

// Create a custom hook to use the context
export const useConfig = () => {
  const context = useContext(ConfigContext);
  if (context === undefined) {
    throw new Error('useConfig must be used within a ConfigProvider');
  }
  return context;
};
