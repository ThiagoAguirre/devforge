const PATHS = {
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0zM4 21c0-4 3.6-6 8-6s8 2 8 6',
  moon: 'M21 13a9 9 0 1 1-10-10 7 7 0 0 0 10 10z',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  sidebar: 'M3 4h18v16H3zM9 4v16',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',
  image: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12 4 7.5',
  volume: 'M3 4h18v5H3zM5 9v11h14V9M10 13h4',
  file: 'M14 2H6v20h13V7zM14 2v5h5M9 12h7M9 16h7',
  tool: 'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-8 8l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 8-8z',
  helm: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0zM14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM12 2v8M12 14v8M2 12h8M14 12h8',
  chip: 'M6 6h12v12H6zM10 10h4v4h-4zM9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4',
  plug: 'M9 2v6M15 2v6M6 8h12v3a6 6 0 0 1-12 0zM12 17v5',
  disk: 'M3 13l3-8h12l3 8v6H3zM3 13h18M16 16h2',
  redis: 'M2 7l10-4 10 4-10 4zM2 12l10 4 10-4M2 17l10 4 10-4',
  star: 'M12 2l3 6.4 7 .9-5.1 4.9 1.3 7-6.2-3.4-6.2 3.4 1.3-7L2 9.3l7-.9z',
  pulse: 'M2 12h5l3-9 4 18 3-9h5',
  back: 'M20 12H4m6-6-6 6 6 6',
  folder: 'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0zM15 15l6 6',
  arrow: 'M5 19 19 5M6 5h13v13',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  close: 'M6 6l12 12M18 6L6 18',
  overview: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  terminal: 'M4 17l6-5-6-5M12 19h8',
  database:
    'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3',
  docker: 'M2 13h15q3 0 3-4l2 3q0 2-3 3-2 6-10 6-6 0-7-8zM4 10h2m2 0h2m2 0h2M8 7h2m2 0h2m-2-3h2',
  network: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4',
  kafka: 'M12 4v16M4 8l8 4 8-4M4 16l8-4 8 4',
  cloud: 'M7 18a4 4 0 0 1-.5-8 6 6 0 0 1 11.5 1.5A3.5 3.5 0 0 1 17.5 18z',
  architecture: 'M3 3h6v6H3zM15 15h6v6h-6zM9 6h9v9',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  group: 'M4 4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M4 8V4M9 9h6v6H9z',
  spark: 'M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2zM19 16v4M17 18h4',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16',
  key: 'M13 15a5 5 0 1 1-10 0 5 5 0 1 1 10 0zM11.5 11.5 20 3M16 7l3 3',
  help: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0zM9.5 9.3a2.6 2.6 0 0 1 5 .9c0 1.8-2.5 2.2-2.5 3.8M12 17v.5',
  branch:
    'M8 5a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM8 19a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM20 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0zM6 7v10M18 9c0 5-12 3-12 8',
  check: 'M4 12l5 5L20 6',
  book: 'M4 4h6a2 2 0 0 1 2 2v14a2 2 0 0 0-2-2H4zM20 4h-6a2 2 0 0 0-2 2v14a2 2 0 0 1 2-2h6z'
}

export type IconName = keyof typeof PATHS

/** Traço de um ícone, para desenhar fora da tela */
export const iconPath = (name: IconName): string => PATHS[name]
