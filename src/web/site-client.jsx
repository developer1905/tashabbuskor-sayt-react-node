import { hydrateRoot } from 'react-dom/client';
import { SiteApp } from './site.jsx';

const data = JSON.parse(document.getElementById('page-data').textContent);
hydrateRoot(document.getElementById('root'), <SiteApp data={data} />);
