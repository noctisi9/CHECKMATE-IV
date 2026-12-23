// Android back button: go back a screen, or leave the app from the intro
(function(){
  const App = window.Capacitor && window.Capacitor.Plugins.App;
  if (!App) return;
  App.addListener('backButton', () => {
    const b = document.getElementById('navback');
    if (b && b.offsetParent !== null && getComputedStyle(b).display !== 'none') b.click();
    else App.exitApp();
  });
})();
