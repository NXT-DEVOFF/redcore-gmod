#!/usr/bin/env node
/**
 * Execute les tests Lua de non-regression de l'addon avec fengari (Lua 5.3 en JS).
 * Aucun serveur Garry's Mod n'est requis : les API GMod sont simulees par les tests.
 */
const path = require('node:path');
const { lua, lauxlib, lualib, to_luastring, to_jsstring } = require('fengari');

const root = path.resolve(__dirname, '..');
process.chdir(root);

const files = [
  'addon/test/sv_screen.test.lua',
  'addon/test/cl_screen.test.lua',
  'addon/test/sv_commands.test.lua',
  'addon/test/sv_agent.test.lua',
  'addon/test/sv_anticheat.test.lua',
  'addon/test/sv_menu_net.test.lua',
  'addon/test/sh_util.test.lua',
];

let failed = false;

for (const file of files) {
  const state = lauxlib.luaL_newstate();
  lualib.luaL_openlibs(state);
  const status = lauxlib.luaL_dofile(state, to_luastring(path.resolve(root, file)));
  if (status !== lua.LUA_OK) {
    const message =
      typeof lua.lua_tojsstring === 'function'
        ? lua.lua_tojsstring(state, -1)
        : to_jsstring(lua.lua_tostring(state, -1));
    console.error(`ADDON_TEST_FAILED ${file}: ${message}`);
    failed = true;
  } else {
    console.log(`ADDON_TEST_OK ${file}`);
  }
  lua.lua_close(state);
}

if (failed) {
  console.error('ADDON_TESTS_FAILED');
  process.exit(1);
}

console.log('ADDON_TESTS_OK');
