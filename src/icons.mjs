// Fixed, local line icons. No markup is parsed from user input.
const paths = {
  files: 'M3 7l9-4 9 4-9 4zM3 12l9 4 9-4M3 17l9 4 9-4',
  report: 'M14 3H5v18h14V8zM14 3v5h5M9 16v-2m3 2v-5m3 5v-3',
  lock: 'M6 10h12v10H6zM8 10V7a4 4 0 1 1 8 0v3m-4 4v2',
  terminal: 'M4 6l6 6-6 6m8 0h8',
  link: 'M10 13a4 4 0 0 0 6 0l4-4a4.25 4.25 0 0 0-6-6l-2 2M14 11a4 4 0 0 0-6 0l-4 4a4.25 4.25 0 0 0 6 6l2-2',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4',
  arrow: 'M3 12h17m-6-6 6 6-6 6',
  reset: 'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  observe: 'M21 13a5 5 0 0 1-5 5h-6l-6 4v-6a5 5 0 0 1-1-3V8a5 5 0 0 1 5-5h8a5 5 0 0 1 5 5zM8 9h8m-8 4h4',
  code: 'M7 7l-5 5 5 5m10-10 5 5-5 5m-3-14-4 18',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 4-6 16 0 20 6-4 6-16 0-20',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  copy: 'M9 9h11v12H9zM5 15H3V3h11v2',
  pass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12l3 3 5-6',
  warning: 'M12 3 1.8 20h20.4zM12 9v4m0 3.5v.1',
  missing: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 12h8',
  unknown: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4.5 2.6Q12 12.5 12 14m0 3v.1',
  demo: 'M5 4h14v16H5zM9 8l6 4-6 4z',
  branch: 'M10 3h4v4h-4zm2 4v5M5 16v-4h14v4M3 16h4v4H3zm14 0h4v4h-4z',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M17 7l-3 7-7 3 3-7z',
  outside: 'M6 18 18 6H7m11 0v11'
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[name]);
  svg.append(path);
  return svg;
}
