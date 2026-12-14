// A dish is only a description: what it is served in, what is inside, and what flies out of it.
// [ingredient, how many, size, where it starts, where it flies, extra]
//   starts: heap (piled up), top (lying on the surface), in (hidden inside), or exact spots
//   flies:  near, mid, far, up, or exact spots
export const DISHES = {
  biryani: { tone: '#8f4a0c', glow: '#ffb03a', vessel: 'handi', steam: 1,
    pieces: [
      ['rice', 520, .185, 'bed', 'stay', { colors: ['#fffaf0', '#fffaf0', '#fff3da', '#ffc93c', '#f79a1c'] }], ['rice', 460, .185, 'heap', 'cloud', { colors: ['#fffaf0', '#fffaf0', '#fff3da', '#ffc93c', '#f79a1c'] }],
      ['chicken', 6, .46, 'peak', 'near'], ['drumstick', 2, .5, [[-.62, .55, .55, .2, .4, 1.15], [.7, .5, .6, .3, -.5, -1.2]], [[-1.15, 1.5, .7, .3, .4, .75], [1.2, 1.85, .6, .2, -.3, -.65]]],
      ['crisp', 34, .19, 'peak', 'mid'], ['mint', 12, .3, 'peak', 'far'], ['coriander', 8, .25, 'peak', 'far'], ['saffron', 14, .15, 'peak', 'mid'],
      ['anise', 3, .24, 'in', 'far'], ['cinnamon', 3, .22, 'in', 'far'], ['cardamom', 7, .12, 'in', 'mid'], ['lemon', 2, .34, 'in', 'far'], ['cashew', 7, .16, 'peak', 'mid'],
    ] },
  makhani: { tone: '#8a2408', glow: '#ff7a35', vessel: 'karahi', steam: .6, fill: { c: '#d9500c', b: '#f08a2a', swirl: true }, splash: { c: '#e0600f', b: '#f5922e', r: .78, h: 1.75 },
    pieces: [
      ['paneer', 10, .31, 'float', 'up'], ['butter', 1, .34, [[0, .16, .1, .1, .5, 0]], [[.1, 2.05, .5, .5, .7, .3]]], ['drop', 46, .07, 'in', 'cloud', { liquid: 1 }], ['drop', 16, .06, 'in', 'mid', { color: '#fff1dc' }],
      ['tomato', 3, .3, 'in', 'far'], ['chilli', 3, .32, 'in', 'far'], ['cashew', 8, .17, 'in', 'mid'], ['coriander', 8, .24, 'top', 'far'], ['garlic', 6, .15, 'in', 'far'], ['cardamom', 5, .11, 'in', 'mid'],
    ] },
  kebab: { tone: '#703416', glow: '#ff8d4a', vessel: 'slate', steam: .45, smoke: 1,
    pieces: [
      ['kebab', 3, .8, [[0, .34, -.62, 0, .1, 0], [.06, .34, .08, 0, .05, 0], [-.04, .34, .78, 0, .13, 0]], [[-.15, 1.95, -.5, .3, .2, .34], [.1, 1.08, .3, -.3, -.1, -.2], [.1, .28, .85, .2, .15, .12]]],
      ['skewer', 3, .86, [[0, .34, -.62, 0, .1, 0], [.06, .34, .08, 0, .05, 0], [-.04, .34, .78, 0, .13, 0]], [[-.15, 1.95, -.5, .3, .2, .34], [.1, 1.08, .3, -.3, -.1, -.2], [.1, .28, .85, .2, .15, .12]]],
      ['onion', 7, .33, [[1.5, .1, .9, 1.5, 0, 0], [1.72, .16, 1.05, 1.4, .1, .3], [1.4, .2, 1.15, 1.7, 0, .5], [-1.6, .1, 1.1, 1.5, 0, 0], [-1.45, .17, 1.25, 1.4, 0, .4], [1.65, .24, .85, 1.6, .2, 0], [-1.7, .2, .95, 1.7, 0, 0]], 'far'],
      ['wedge', 3, .32, [[-1.75, .22, .4, 0, .4, 1.5], [-1.95, .22, .75, .3, 1.2, 1.4], [1.95, .22, .5, 0, 2, 1.5]], 'far'],
      ['mint', 12, .27, 'top', 'far'], ['coriander', 8, .24, 'top', 'far'], ['greenchilli', 3, .3, 'top', 'far'], ['drop', 34, .042, 'in', 'cloud', { color: '#6f9a30' }], ['chilli', 2, .28, 'top', 'far'], ['pepper', 6, .22, 'in', 'mid'],
    ] },
  naan: { tone: '#86530f', glow: '#ffc36a', vessel: 'slate', steam: .7,
    pieces: [
      ['naan', 3, 1.02, [[-.25, .12, -.3, 0, .3, 0], [.22, .34, .05, .04, -.5, .05], [0, .56, .3, .06, .15, -.04]], [[-.78, 1.75, -.5, .95, .3, .35], [.95, 1.5, -.2, .9, -.5, -.3], [-.05, .62, .7, .62, .15, .05]]],
      ['butter', 2, .32, [[0, .86, .35, 0, .5, 0], [1.75, .22, .9, 0, .3, 0]], [[.1, 1.72, 1, .4, .8, .3], [1.75, .7, .8, .5, .4, .6]]],
      ['garlic', 18, .15, 'top', 'mid'], ['coriander', 16, .23, 'top', 'far'], ['drop', 30, .06, 'in', 'cloud', { color: '#ffc443' }], ['greenchilli', 2, .28, 'top', 'far'], ['sesame', 50, .05, 'in', 'cloud'],
    ] },
  lassi: { tone: '#a86503', glow: '#ffc021', vessel: 'glass', cold: 1, fill: { c: '#ff9606', b: '#ffae26' }, splash: { c: '#ff9c0a', b: '#ffb838', r: .5, h: 1.25, y: 1.32 },
    pieces: [
      ['mango', 11, .27, 'inglass', 'far'], ['ice', 6, .34, 'inglass', 'mid'], ['mint', 10, .27, 'rim', 'far'], ['drop', 60, .075, 'inglass', 'cloud', { liquid: 1 }], ['pistachio', 16, .11, 'rim', 'mid'], ['saffron', 12, .14, 'rim', 'mid'], ['cardamom', 5, .12, 'inglass', 'far'],
    ] },
  jamun: { tone: '#6b1430', glow: '#ff8aa8', vessel: 'bowl', steam: .5, fill: { c: '#8e3a08', b: '#c4620f' }, splash: { c: '#b4560c', b: '#e08a1d', r: .72, h: 1.45 },
    pieces: [
      ['jamun', 6, .4, [[-.5, .26, .3, 0, 0, 0], [.42, .26, .42, 0, 1, 0], [.02, .28, -.45, 0, 2, 0], [.86, .24, -.25, 0, 3, 0], [-.88, .24, -.3, 0, 4, 0], [0, .72, .05, 0, 5, 0]], [[-1.05, 1.35, .6, 1, 0, 0], [1.1, 1.5, .5, 0, 1, 1], [-.45, 2.2, -.3, 0, 2, 0], [.6, 2.35, 0, 1, 3, 0], [-1.75, 2.05, -.4, 0, 4, 1], [.05, 1.35, .8, 1, 5, 0]]],
      ['petal', 16, .25, 'top', 'far'], ['pistachio', 26, .1, 'top', 'mid'], ['drop', 50, .065, 'in', 'cloud', { liquid: 1 }], ['saffron', 14, .14, 'top', 'mid'], ['cardamom', 6, .12, 'in', 'far'], ['cashew', 5, .16, 'in', 'far'],
    ] },
  burger: { tone: '#7a1f0c', glow: '#ff9a4a', vessel: 'board', steam: .5, centre: 1.15,
    pieces: [
      ['bunbase', 1, 1.02, [[0, .28, 0, 0, 0, 0]], [[0, .1, 0, .08, .2, .04]]], ['lettuce', 1, 1.0, [[0, .5, 0, 0, 0, 0]], [[-.05, .62, 0, .16, .5, -.1]]], ['patty', 1, 1.06, [[0, .72, 0, 0, 0, 0]], [[.05, 1.02, 0, .14, .6, .07]]], ['cheese', 1, 1.04, [[0, .93, 0, 0, .6, 0]], [[0, 1.38, 0, .14, 1.1, -.04]]],
      ['tomato', 2, .56, [[-.4, 1.0, .12, 0, 0, 0], [.42, 1.02, .1, .02, 1, 0]], [[-.52, 1.74, .2, .3, 0, .25], [.55, 1.68, .25, .25, 1, -.2]]],
      ['onion', 3, .42, [[0, 1.1, .3, 1.57, 0, 0], [-.3, 1.12, -.2, 1.57, 0, 0], [.3, 1.12, -.2, 1.57, 0, 0]], [[-1.65, 1.9, .5, 1, .4, 0], [1.6, 1.25, .6, .6, -.4, 0], [1.5, 2.3, 0, 1.2, .3, 0]]],
      ['pickle', 4, .28, [[-.5, 1.1, .5, 0, 0, 0], [.5, 1.1, .45, 0, 0, 0], [0, 1.1, -.5, 0, 0, 0], [0, 1.1, .62, 0, 0, 0]], [[-1.5, 1.05, .8, 1, 0, .4], [1.75, 1.95, .3, 1.2, 0, .3], [-1.3, 2.35, -.2, 1, 0, -.4], [1.25, .6, 1, .9, 0, -.5]]],
      ['buntop', 1, 1.04, [[0, 1.16, 0, 0, 0, 0]], [[.02, 2.08, 0, .16, .4, -.09]]], ['sesame', 46, .065, 'bun', 'buntop'],
      ['drop', 26, .06, 'in', 'cloud', { color: '#c81f10' }], ['chip', 9, .36, 'in', 'far'],
    ] },
  pizza: { tone: '#6f1710', glow: '#ff8a3c', vessel: 'none', steam: .6, tilt: .82, centre: .75,
    pieces: [
      ['slice', 8, 1.75, 'wedges', 'apart'], ['pepperoni', 13, .26, 'pizza', 'rise'], ['basil', 10, .26, 'pizza', 'rise'], ['olive', 14, .12, 'pizza', 'rise'], ['mushroom', 9, .2, 'pizza', 'rise', { flat: 1 }], ['greenpepper', 8, .2, 'pizza', 'rise'], ['drop', 30, .05, 'in', 'cloud', { color: '#c9240e' }], ['garlic', 8, .11, 'pizza', 'rise'],
    ] },
  shake: { tone: '#8a1a48', glow: '#ff7fb0', vessel: 'glass', cold: 1, fill: { c: '#ee5f88', b: '#f78ba8' }, splash: { c: '#f06890', b: '#fa9cb6', r: .5, h: 1.25, y: 1.32 },
    pieces: [
      ['strawberry', 8, .35, 'inglass', 'far'], ['ice', 4, .3, 'inglass', 'mid'], ['drop', 70, .075, 'inglass', 'cloud', { liquid: 1 }], ['drop', 18, .07, 'inglass', 'mid', { color: '#fff4ee' }], ['mint', 8, .25, 'rim', 'far'], ['petal', 6, .18, 'rim', 'mid'],
    ] },
}

// The same dish made another way, so the picture always matches what is on the plate.
const from = (id, less, more = [], rest = {}) => ({ ...DISHES[id], ...rest, pieces: [...DISHES[id].pieces.filter(p => !less.includes(p[0])), ...more] })
Object.assign(DISHES, {
  biryaniMeat: from('biryani', ['drumstick', 'chicken'], [['chicken', 8, .44, 'peak', 'near', { tint: [.62, .5, .42] }]]),
  biryaniVeg: from('biryani', ['drumstick', 'chicken'], [['pepper', 9, .3, 'peak', 'near'], ['tomato', 4, .32, 'peak', 'near'], ['greenchilli', 3, .34, 'peak', 'near'], ['cashew', 8, .22, 'peak', 'near'], ['onion', 4, .3, 'peak', 'mid']]),
  curryChicken: from('makhani', ['paneer'], [['chicken', 8, .36, 'float', 'up']]),
  naanPlain: from('naan', ['garlic', 'greenchilli']),
  lassiPlain: from('lassi', ['mango', 'pistachio', 'saffron'], [], { tone: '#6b4a5c', glow: '#ffe3c0', fill: { c: '#f3e4cc', b: '#fff3e0' }, splash: { c: '#f3e6d0', b: '#fff6e8', r: .5, h: 1.25, y: 1.32 } }),
  burgerGold: from('burger', ['patty'], [['patty', 1, 1.06, [[0, .72, 0, 0, 0, 0]], [[.05, 1.02, 0, .14, .6, .07]], { tint: [3.6, 4.4, 4.2] }]]),
  pizzaPlain: from('pizza', ['pepperoni', 'olive', 'mushroom', 'greenpepper', 'garlic'], [['basil', 9, .3, 'pizza', 'rise']]),
  pizzaVeg: from('pizza', ['pepperoni'], [['greenpepper', 10, .24, 'pizza', 'rise'], ['onion', 6, .22, 'pizza', 'rise', { flat: 1 }]]),
  pizzaChicken: from('pizza', ['pepperoni'], [['chicken', 12, .19, 'pizza', 'rise']]),
})
