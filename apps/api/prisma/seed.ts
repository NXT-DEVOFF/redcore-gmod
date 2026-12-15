/**
 * Seed REDCORE.
 *
 * - Cree/actualise les roles systeme et le catalogue de modules.
 * - Cree le compte proprietaire a partir de OWNER_EMAIL / OWNER_PASSWORD.
 * - `--demo` ajoute deux serveurs explicitement prefixes [DEMO]. Aucune donnee
 *   simulee n'est creee sans ce drapeau, et aucun faux joueur n'est genere.
 */
import { PrismaClient } from '@prisma/client';
import { hash } from 'bcryptjs';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'node:path';
import { ANTICHEAT_RULES, checkPassword, REDCORE_MODULES, SYSTEM_ROLES } from '@redcore/shared';

loadEnv({ path: [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')], quiet: true });

const prisma = new PrismaClient();
const demo = process.argv.includes('--demo');

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    console.error(`[seed] Variable ${name} manquante. Lancez \`npm run setup:env\` puis completez-la.`);
    process.exit(1);
  }
  return value;
}

async function seedRoles(): Promise<void> {
  for (const definition of SYSTEM_ROLES) {
    const existing = await prisma.role.findUnique({ where: { key: definition.key } });

    if (!existing) {
      await prisma.role.create({
        data: {
          key: definition.key,
          name: definition.name,
          description: definition.description,
          priority: definition.priority,
          isSystem: true,
          permissions: {
            create: definition.permissions.map((permission) => ({ permission })),
          },
        },
      });
      console.log(`[seed] Role cree : ${definition.key} (${definition.permissions.length} permissions)`);
      continue;
    }

    // Ne jamais ecraser une personnalisation de permissions existante.
    await prisma.role.update({
      where: { id: existing.id },
      data: {
        name: definition.name,
        description: definition.description,
        priority: definition.priority,
        isSystem: true,
      },
    });
    const count = await prisma.rolePermission.count({ where: { roleId: existing.id } });
    if (count === 0) {
      await prisma.rolePermission.createMany({
        data: definition.permissions.map((permission) => ({
          roleId: existing.id,
          permission,
        })),
      });
      console.log(`[seed] Permissions restaurees pour ${definition.key}.`);
    }
  }
}

async function seedOwner(): Promise<void> {
  const email = requireEnv('OWNER_EMAIL').toLowerCase();
  const password = requireEnv('OWNER_PASSWORD');
  const displayName = process.env.OWNER_NAME?.trim() || 'Proprietaire';

  const passwordCheck = checkPassword(password);
  if (!passwordCheck.valid) {
    console.error(`[seed] OWNER_PASSWORD ne respecte pas la politique : ${passwordCheck.issues.join(' ')}`);
    process.exit(1);
  }

  const role = await prisma.role.findUnique({ where: { key: 'OWNER' } });
  if (!role) throw new Error('Role OWNER introuvable.');

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`[seed] Compte proprietaire deja present (${email}) — mot de passe inchange.`);
    return;
  }

  const usernameBase = email.split('@')[0]?.replace(/[^a-z0-9._-]/g, '') || 'owner';
  const user = await prisma.user.create({
    data: {
      email,
      username: usernameBase.slice(0, 24),
      displayName,
      passwordHash: await hash(password, 12),
      roleId: role.id,
      status: 'ACTIVE',
      mustChangePassword: false,
    },
  });
  console.log(`[seed] Compte proprietaire cree : ${user.email} (role OWNER).`);
}

async function seedAnticheat(): Promise<void> {
  for (const rule of ANTICHEAT_RULES) {
    await prisma.anticheatRule.upsert({
      where: { key: rule.key },
      create: {
        key: rule.key,
        label: rule.label,
        description: rule.description,
        category: rule.category,
        weight: rule.defaultWeight,
        threshold: rule.defaultThreshold,
        action: rule.defaultAction,
        enabled: true,
      },
      // Ne jamais ecraser une configuration choisie par l'administrateur.
      update: { label: rule.label, description: rule.description, category: rule.category },
    });
  }
  console.log(`[seed] Regles anticheat initialisees (${ANTICHEAT_RULES.length} entrees).`);
}

async function seedModules(): Promise<void> {
  for (const module of REDCORE_MODULES) {
    await prisma.moduleState.upsert({
      where: { moduleKey: module.key },
      create: { moduleKey: module.key, enabled: true },
      update: {},
    });
  }
  console.log(`[seed] Catalogue de modules initialise (${REDCORE_MODULES.length} entrees).`);
}

async function seedDemo(): Promise<void> {
  const fixtures = [
    {
      name: '[DEMO] Serveur DarkRP — Vitrine',
      slug: 'demo-darkrp-vitrine',
      description:
        "Serveur de demonstration cree par `npm run db:seed:demo`. Aucune donnee simulee : l'agent n'est pas connecte, le statut reste inconnu.",
      environment: 'TEST' as const,
      maxPlayers: 64,
    },
    {
      name: '[DEMO] Serveur DarkRP — Test',
      slug: 'demo-darkrp-test',
      description:
        'Environnement de test de la plateforme. Association Pterodactyl et agent a configurer manuellement.',
      environment: 'DEV' as const,
      maxPlayers: 32,
    },
  ];

  for (const fixture of fixtures) {
    await prisma.gameServer.upsert({
      where: { slug: fixture.slug },
      create: {
        name: fixture.name,
        slug: fixture.slug,
        description: fixture.description,
        environment: fixture.environment,
        maxPlayers: fixture.maxPlayers,
      },
      update: {},
    });
  }
  console.log('[seed] Serveurs DEMO crees (explicitement prefixes [DEMO], sans agent).');
}

async function main(): Promise<void> {
  console.log('[seed] Demarrage.');
  await seedRoles();
  await seedOwner();
  await seedModules();
  await seedAnticheat();
  if (demo) await seedDemo();

  const [users, roles, servers] = await Promise.all([
    prisma.user.count(),
    prisma.role.count(),
    prisma.gameServer.count(),
  ]);
  console.log(`[seed] Termine : ${users} compte(s), ${roles} role(s), ${servers} serveur(s).`);
}

main()
  .catch((error) => {
    console.error('[seed] Echec :', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
