/*
  The screen files, loaded in this order. placeholders.js registers every route; each later file replaces
  the placeholders of the screens it builds (same id). One file per builder, so nobody edits a shared file.
*/
FB.loadScreens([
  'placeholders.js',
  'reference.js',
  'kid-auth.js',
  'parent-money.js',
  'parent-plans.js',
  'parent-admin.js',
  'parent-rewards.js',
]);
