import {readFile,writeFile} from 'node:fs/promises';
const source=await readFile(new URL('../src/view.mjs',import.meta.url),'utf8');
const common='// Generated from src/view.mjs by tools/build.mjs.\n'+source.replace(/^export function /gm,'function ');
const endings={
  'web.mjs':`export function activate(api) {
  const mount=api.dom.mount('app');
  if(!mount) return;
  const dispose=renderDaymark(mount.container,api,'web');
  return ()=>{dispose();mount.dispose();};
}`,
  'desktop.js':`define({activate(api) {
  const container=document.createElement('div');
  api.dom.mount(container,document.body);
  return renderDaymark(container,api,'desktop');
}});`,
  'page.mjs':`export function mount(root,api) {
  return renderDaymark(root,api,'page');
}`
};
for(const [name,end] of Object.entries(endings))
  await writeFile(new URL('../ui/'+name,import.meta.url),common+'\n'+end+'\n');
