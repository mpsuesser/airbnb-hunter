import './style.css';
import logo from '/icon/96.png';

document.querySelector<HTMLDivElement>('#app')!.innerHTML = `
  <header>
    <img src="${logo}" class="logo" alt="" />
    <div>
      <h1>Airbnb Hunter</h1>
      <p class="tagline">v${browser.runtime.getManifest().version}: installed and ready.</p>
    </div>
  </header>
`;
