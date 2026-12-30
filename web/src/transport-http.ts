import type { Transport } from './api';

export const transport: Transport = {
  demo: false,
  async call(method, path, body) {
    const r = await fetch(`/api${path}`, { method, headers: body === undefined ? {} : { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
    return { status: r.status, data: await r.json() };
  },
  upload: (file, use, progress) => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/uploads?use=${use}`);
    x.responseType = 'json';
    x.upload.onprogress = (e) => e.lengthComputable && progress?.(e.loaded / e.total);
    x.onload = () => resolve({ status: x.status, data: x.response ?? {} });
    x.onerror = () => reject(new Error('network'));
    x.send(file);
  }),
  open(path) { window.open(`/api${path}`, '_blank', 'noopener'); },
};
