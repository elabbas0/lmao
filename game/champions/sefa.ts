import type { ChampionDef } from './types';

const GLASS = 0xb48cff, HOT = 0xff7a4a;

export const sefa: ChampionDef = {
  id: 'sefa', name: 'Sefa', title: 'the Glass Witch', role: 'Mage', difficulty: 2, color: GLASS,
  blurb: 'Every mirror in the old palace broke on the same night. She kept the pieces.',
  stats: { maxHp: 540, maxMana: 420, hpRegen: 1.1, manaRegen: 2.8, attack: 51, armor: 22, ward: 30, attackSpeed: 0.63, moveSpeed: 330, range: 550 },
  growth: { maxHp: 92, maxMana: 32, hpRegen: 0.11, manaRegen: 0.18, attack: 3, armor: 4.2, ward: 1.3, bonusAttackSpeed: 0.014 },
  build: ['apprenticeRing', 'redVial', 'boots', 'tempestTome', 'mageBoots', 'archcrown', 'voidstaff', 'cinderGrimoire', 'frostglass'],
  maxOrder: [0, 1, 2],
  passive: {
    name: 'Hairline',
    description: 'Abilities crack their targets for 4 seconds. Your next basic attack shatters the crack for 20 (+9 per level, +25% power) magic damage.',
    onAbilityDamage(sim, self, target) { sim.buff(self, target, { id: 'crack', duration: 4, mark: 'marked' }); },
    onAttack(sim, self, target) {
      if (target.buff('crack')?.source !== self) return;
      sim.removeBuff(target, 'crack');
      sim.fx('blast', target, 90, 0.3, GLASS);
      sim.damage(self, target, 20 + 9 * self.level + self.stats.power * 0.25, 'magic', { quiet: true });
    },
  },
  abilities: [
    {
      name: 'Splinter',
      description: 'Throw a pane that deals {damage} (+70% power) magic damage to the first enemy hit, then bursts into three shards behind it for {shards} (+30% power) each.',
      values: { damage: [75, 115, 155, 195, 235], shards: [35, 55, 75, 95, 115] },
      targeting: 'direction', range: 900, size: 60, cooldown: [6, 5.6, 5.2, 4.8, 4.4], cost: [50, 55, 60, 65, 70], windup: 0.22, ai: 'damage',
      cast({ sim, caster, dx, dy, value }) {
        const damage = value('damage') + caster.stats.power * 0.7, shard = value('shards') + caster.stats.power * 0.3;
        sim.missile({
          look: 'shard', color: GLASS, source: caster, dx, dy, range: 900, speed: 1350, radius: 60,
          onHit(first, m) {
            sim.damage(caster, first, damage, 'magic');
            for (const turn of [-0.45, 0, 0.45]) {
              const c = Math.cos(turn), s = Math.sin(turn);
              const splinter = sim.missile({
                look: 'shard', color: GLASS, source: caster, from: { x: m.x, y: m.y }, dx: dx * c - dy * s, dy: dx * s + dy * c,
                range: 380, speed: 1500, radius: 35, onHit: (u) => { sim.damage(caster, u, shard, 'magic'); },
              });
              splinter.hit.add(first);
            }
          },
        });
      },
    },
    {
      name: 'Kilnburst',
      description: 'After a moment the ground erupts, dealing {damage} (+75% power) magic damage and slowing by 45% for 1.5 seconds.',
      values: { damage: [80, 125, 170, 215, 260] },
      targeting: 'point', range: 850, size: 210, cooldown: [11, 10.5, 10, 9.5, 9], cost: [65, 70, 75, 80, 85], windup: 0.2, ai: 'damage',
      cast({ sim, caster, x, y, value }) {
        const damage = value('damage') + caster.stats.power * 0.75, at = { x, y };
        sim.fx('warn', at, 210, 0.65, HOT, caster.team);
        sim.after(0.65, () => {
          sim.fx('blast', at, 210, 0.5, HOT);
          for (const u of sim.enemiesIn(caster, at, 210)) {
            sim.damage(caster, u, damage, 'magic');
            sim.buff(caster, u, { id: 'kiln', duration: 1.5, slow: 0.45, mark: 'burning' });
          }
        });
      },
    },
    {
      name: 'Mirror Step',
      description: 'Step through glass to a nearby spot. The pane left behind shatters after 0.8 seconds for {damage} (+50% power) magic damage and a 30% slow.',
      values: { damage: [60, 95, 130, 165, 200] },
      targeting: 'point', range: 380, cooldown: [20, 18, 16, 14, 12], cost: [70], windup: 0, instant: true, ai: 'escape',
      cast({ sim, caster, x, y, value }) {
        const pane = { x: caster.x, y: caster.y }, damage = value('damage') + caster.stats.power * 0.5;
        sim.fx('warn', pane, 230, 0.8, GLASS, caster.team);
        sim.teleport(caster, { x, y });
        sim.fx('blink', caster, 80, 0.4, GLASS);
        sim.after(0.8, () => {
          sim.fx('blast', pane, 230, 0.4, GLASS);
          for (const u of sim.enemiesIn(caster, pane, 230)) {
            sim.damage(caster, u, damage, 'magic');
            sim.buff(caster, u, { id: 'pane', duration: 1.5, slow: 0.3 });
          }
        });
      },
    },
    {
      name: 'Cathedral of Glass',
      description: 'Raise a ring of falling glass for 3 seconds, dealing {damage} (+22% power) magic damage every half second. When it collapses, enemies inside are rooted for 1.2 seconds.',
      values: { damage: [45, 70, 95] },
      targeting: 'point', range: 900, size: 380, cooldown: [100, 85, 70], cost: [100], windup: 0.35, ai: 'burst',
      cast({ sim, caster, x, y, value }) {
        const damage = value('damage') + caster.stats.power * 0.22;
        sim.fx('crystals', { x, y }, 380, 3.2, GLASS);
        sim.zone({
          source: caster, x, y, radius: 380, duration: 3, every: 0.5, color: GLASS,
          onTick(z) {
            for (const u of sim.enemiesIn(caster, z, 380)) {
              sim.damage(caster, u, damage, 'magic');
              sim.buff(caster, u, { id: 'cathedral', duration: 0.6, slow: 0.25 });
            }
          },
          onEnd(z) {
            sim.fx('blast', z, 380, 0.5, GLASS);
            for (const u of sim.enemiesIn(caster, z, 380)) sim.buff(caster, u, { id: 'rubble', duration: 1.2, root: true });
          },
        });
      },
    },
  ],
};
