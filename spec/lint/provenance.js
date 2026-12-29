/**
 * Redocly rule: everything in the spec must say where it came from.
 *
 * `x-source` links the page that documents it. `x-inferred: true` marks an
 * assumption, and the description must then start with "Assumed".
 */
function problems(node) {
  const inferred = node['x-inferred'];
  const source = node['x-source'];

  if (inferred !== undefined && inferred !== true) {
    return ['x-inferred must be true or left out.'];
  }
  if (!inferred && !source) {
    return ['needs x-source (a docs URL) or x-inferred: true.'];
  }

  const found = [];
  if (source && !/^https:\/\/([\w-]+\.)?dreambase\.com\//.test(source)) {
    found.push('x-source must be a dreambase.com URL.');
  }
  if (inferred && !/^Assumed\b/.test(node.description ?? '')) {
    found.push('is inferred, so its description must start with "Assumed".');
  }
  return found;
}

function check(label, node, { report, location }) {
  for (const problem of problems(node)) {
    report({ message: `${label} ${problem}`, location });
  }
}

const declared = () => ({
  Operation(operation, ctx) {
    check(`Operation ${operation.operationId}`, operation, ctx);
  },
  Parameter(parameter, ctx) {
    check(`Parameter "${parameter.name}"`, parameter, ctx);
  },
  Response(response, ctx) {
    check(`Response ${ctx.key}`, response, ctx);
  },
  SchemaProperties(properties, { report, location }) {
    // Properties are read before $refs resolve, so provenance sits next to the
    // $ref: the same schema can be documented in one place and assumed in another.
    for (const [name, property] of Object.entries(properties)) {
      check(`Property "${name}"`, property, {
        report,
        location: location.child([name]),
      });
    }
  },
});

export default () => ({
  id: 'provenance',
  rules: { oas3: { declared } },
});
