/** Baut DOM-Elemente ohne innerHTML, damit eingegebener Text nie als HTML ausgeführt wird. */
export function h(tag, props = {}, ...children) {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
    else if (name === 'class') element.className = value;
    else if (name in element && name !== 'list') element[name] = value;
    else element.setAttribute(name, value === true ? '' : value);
  }
  element.append(...children.flat().filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

export function svg(tag, attributes = {}, ...children) {
  const element = document.createElementNS(SVG_NAMESPACE, tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, value);
  element.append(...children);
  return element;
}

const focusKey = (element) => element.getAttribute('href') ?? element.textContent;

/** Ersetzt den Inhalt nur, wenn er anders aussieht, und behält dabei den Tastaturfokus. */
export function replaceIfChanged(container, ...children) {
  const next = h('div', {}, ...children);
  if (next.innerHTML === container.innerHTML) return;
  const focused = container.contains(document.activeElement) && document.activeElement !== container
    ? focusKey(document.activeElement) : null;
  container.replaceChildren(...next.childNodes);
  if (focused === null) return;
  [...container.querySelectorAll('a, button')]
    .find((element) => focusKey(element) === focused)?.focus({ preventScroll: true });
}
