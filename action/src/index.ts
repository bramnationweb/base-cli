import { GitHub } from './github.ts';
import { main } from './main.ts';

process.exitCode = await main(
  new GitHub(process.env, (line) => console.log(line)),
);
