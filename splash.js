// Pantalla de inicio: muestra si se está descargando una versión nueva.
if (window.moldes) window.moldes.onUpdate(s => {
  const st = document.getElementById('st'), bar = document.getElementById('bar'), fill = document.getElementById('fill');
  if (s.state === 'downloading') {
    st.textContent = 'Descargando la versión ' + (s.version || '') + '… ' + (s.percent || 0) + ' %';
    if (s.percent) { bar.classList.add('pct'); fill.style.width = s.percent + '%'; }
  } else if (s.state === 'checking') st.textContent = 'Buscando actualizaciones…';
  else st.textContent = 'Abriendo…';
});
