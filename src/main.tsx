import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'sonner';
import '@fontsource-variable/montserrat';
import './index.css';
import App from './App';
import { ProveedorSesion } from './lib/sesion';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <ProveedorSesion>
        <App />
        <Toaster position="top-center" richColors closeButton />
      </ProveedorSesion>
    </BrowserRouter>
  </StrictMode>,
);
