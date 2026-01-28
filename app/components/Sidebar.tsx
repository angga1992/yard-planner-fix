'use client';

import Link from 'next/link';

const Sidebar = () => {
  return (
    <div style={{ width: '250px', padding: '20px', backgroundColor: '#f0f0f0', height: '100vh' }}>
      <h2>Menu</h2>
      <nav>
        <ul style={{ listStyle: 'none', padding: 0 }}>
          <li style={{ marginBottom: '10px' }}>
            <Link href="/">
              Home
            </Link>
          </li>
          <li style={{ marginBottom: '10px' }}>
            <Link href="/config">
              Konfigurasi
            </Link>
          </li>
        </ul>
      </nav>
    </div>
  );
};

export default Sidebar;
