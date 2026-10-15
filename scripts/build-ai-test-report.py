#!/usr/bin/env python3
"""Build an offline evidence index. This does not run tests or call a model."""
import argparse
import hashlib
import html
import json
from pathlib import Path
import shutil
from datetime import datetime, timezone
from html.parser import HTMLParser

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'test-results/ai-testing'
SOURCES = {'main': ROOT / 'test-results', 'program-standard-fields': ROOT / '.worktrees/program-standard-fields/test-results'}


class ReportText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.hidden = 0
        self.parts = []
        self.title = []
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        if tag in ('script', 'style'):
            self.hidden += 1
        if tag == 'title':
            self.in_title = True
        if tag in ('p', 'div', 'tr', 'details', 'summary', 'h1', 'h2', 'h3', 'li', 'pre', 'br'):
            self.parts.append('\n')

    def handle_endtag(self, tag):
        if tag in ('script', 'style'):
            self.hidden -= 1
        if tag == 'title':
            self.in_title = False

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)
        if self.in_title:
            self.title.append(data)


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()[:20]


def case_rows(value, route=''):
    """Read result containers only; do not interpret proposal payloads as tests."""
    if isinstance(value, list):
        for index, item in enumerate(value):
            if isinstance(item, dict):
                if any(k in item for k in ('instruction', 'prompt', 'scenario')) or ('id' in item and any(k in item for k in ('expected', 'outcome', 'status', 'actual'))):
                    yield route + '/' + str(index), item
                else:
                    yield from case_rows(item, route + '/' + str(index))
    elif isinstance(value, dict):
        for key, child in value.items():
            if key in ('results', 'scenarios', 'cases', 'checks', 'original', 'importedRubric', 'targetedRetest', 'development', 'fullGeneration', 'additionalBrowserChecks'):
                if key == 'checks' and isinstance(child, list):
                    for index, check in enumerate(child):
                        if isinstance(check, dict) and 'name' in check:
                            yield route + '/checks/' + str(index), check
                else:
                    yield from case_rows(child, route + '/' + key)


def outcome(row):
    # Preserve recorded labels. A generated proposal alone does not prove correctness.
    for key in ('outcome', 'resultClass'):
        if row.get(key):
            return str(row[key])
    if isinstance(row.get('pass'), bool):
        return 'passed' if row['pass'] else 'failed'
    if isinstance(row.get('passed'), bool):
        return 'passed' if row['passed'] else 'failed'
    if isinstance(row.get('actual'), dict):
        return str(row['actual'].get('status', 'unclassified'))
    terminal = row.get('terminal')
    if isinstance(terminal, dict):
        return str(terminal.get('status', 'failed' if terminal.get('ok') is False else 'unclassified'))
    return str(row.get('status', 'unclassified'))


def build():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    reports, evidence, cases, executions, replays, expanded_runs = [], [], [], {}, [], []
    for origin, source in SOURCES.items():
        if not source.exists():
            continue
        # Snapshot the input list before creating the archive inside main/test-results.
        files = [p for p in sorted(source.rglob('*')) if p.is_file() and not p.is_symlink() and OUTPUT not in p.parents]
        for path in files:
            relative = path.relative_to(source)
            archive = Path('archive') / origin / relative
            target = OUTPUT / archive
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(path, target)
            entry = {'origin': origin, 'path': str(relative), 'href': archive.as_posix(), 'bytes': path.stat().st_size}
            evidence.append(entry)
            if path.suffix == '.html':
                parser = ReportText()
                parser.feed(path.read_text(errors='replace'))
                reports.append({**entry, 'title': ''.join(parser.title).strip() or relative.parent.name,
                                'text': '\n'.join(line.strip() for line in ''.join(parser.parts).splitlines() if line.strip())})
            if path.suffix != '.json' or path.name in ('results.initial.json', 'manifest.json'):
                continue
            try:
                document = json.loads(path.read_text())
            except (ValueError, UnicodeError):
                continue
            metadata = document if isinstance(document, dict) else {}
            if 'replayOf' in metadata and metadata.get('completed') == metadata.get('total'):
                replays.append(metadata)
            if metadata.get('corpus') == 'expanded-user-scenarios-v1' and metadata.get('completed') == metadata.get('total'):
                expanded_runs.append(metadata)
            date = metadata.get('startedAt') or metadata.get('date') or metadata.get('metadata', {}).get('generatedAt') or ''
            for route, row in case_rows(document):
                prompt = row.get('instruction') or row.get('prompt') or ''
                identity = str(row.get('id') or row.get('scenario') or row.get('name') or route)
                terminal = row.get('terminal') or {}
                job = row.get('job') or {}
                proposal = row.get('proposal') or {}
                execution = row.get('jobId') or job.get('id') or terminal.get('id') or row.get('proposalId') or proposal.get('proposalId')
                key = 'execution:' + str(execution) if execution else 'record:' + digest([origin, str(relative), route, row])
                link = {**entry, 'pointer': route}
                if key in executions:
                    executions[key]['evidence'].append(link)
                    executions[key]['recordedOutcomes'].append(outcome(row))
                    if row.get('regressionContentResult'):
                        executions[key]['raw'] = row
                    elif row.get('outcome') and not executions[key]['raw'].get('outcome'):
                        executions[key]['raw'] = row
                        executions[key]['outcome'] = outcome(row)
                        executions[key]['date'] = date
                    continue
                kind = row.get('kind') or ('Live model' if prompt or metadata.get('realModelCall') else 'Browser / verification')
                if 'browser' in str(relative) and not row.get('jobId'):
                    kind = 'Browser / verification'
                case = {'key': key, 'id': identity, 'prompt': prompt, 'kind': kind,
                        'origin': origin, 'run': str(relative.parent), 'date': row.get('startedAt') or date,
                        'outcome': outcome(row), 'expected': row.get('expected', ''),
                        'category': row.get('category') or row.get('operation') or row.get('section') or '',
                        'evidence': [link], 'recordedOutcomes': [outcome(row)], 'raw': row}
                executions[key] = case
                cases.append(case)
    data = {'generatedAt': datetime.now(timezone.utc).isoformat(), 'reports': reports, 'cases': cases,
            'evidence': evidence, 'notes': [
                'Historical evidence only. Building this report does not rerun tests or certify the current commit.',
                'Matching job/proposal IDs are merged. Records without execution IDs remain separate; their count is not a count of unique model calls.',
                'Recorded outcomes are retained literally. done/generated alone does not establish that the request was followed.',
                'HTML summaries, mocked/unit checks and export evidence remain in the report library; their totals are not added to live case counts.',
                'Earlier audit outcomes for a shared execution are retained as evidence. No inferred latest pass rate is reported.',
                'Legacy fixtures may have been deleted. Replaying a prompt requires a valid syllabus, template mapping and current authorization.'
            ]}
    (OUTPUT / 'catalog.json').write_text(json.dumps(data, ensure_ascii=False, indent=2))
    # Keep the full catalog for future replays; present the latest run with its history.
    latest = json.loads((ROOT / 'test-results/ai-archived-prompts-complete/results.json').read_text())
    latest_rows = {row['id']: row for row in latest['results']}
    scenario_ids = {(row['instruction'], tuple(sorted(row['keys']))): row['id'] for row in latest['results']}
    completed_at = latest['finishedAt']
    for replay in sorted(replays, key=lambda replay: replay['startedAt']):
        for row in replay['results']:
            scenario_id = scenario_ids.get((row['instruction'], tuple(sorted(row['keys']))))
            if scenario_id and row.get('jobId'):
                latest_rows[scenario_id] = {**row, 'id': scenario_id}
                completed_at = max(completed_at, replay.get('recordedAt', replay['startedAt']))
    for expanded in sorted(expanded_runs, key=lambda run: run['startedAt']):
        for row in expanded['results']:
            latest_rows[row['id']] = row
        completed_at = max(completed_at, expanded.get('recordedAt', expanded['startedAt']))
    latest['results'] = list(latest_rows.values())
    latest_ids = {row['jobId'] for row in latest['results'] if row.get('jobId')}
    current_cases = []
    for row in latest['results']:
        history = [case for case in cases
                   if case['prompt'].strip() == row['instruction'].strip()
                   and case['raw'].get('jobId') not in latest_ids]
        history.sort(key=lambda case: case['date'], reverse=True)
        execution = executions.get('execution:' + row.get('jobId', '')) or next(case for case in cases if case['raw'] is row)
        current_cases.append({
            **execution,
            'id': row['id'], 'category': row['originalId'], 'raw': row,
            'outcome': outcome(row),
            'history': history,
        })
    checked = sum(row.get('regressionContentResult') == 'matched-existing-predicates' or row.get('outcome') == 'generated-and-applied-checked' for row in latest['results'])
    unreviewed = sum(row['outcome'] == 'generated-needs-content-review' and row.get('regressionContentResult') != 'matched-existing-predicates' for row in latest['results'])
    report_data = {'generatedAt': data['generatedAt'], 'cases': current_cases, 'completedAt': completed_at,
                   'notes': [
                       f"The {len(current_cases)} scenario records show the latest available result for {len({case['prompt'] for case in current_cases})} distinct prompts, including completed targeted retests and additional field targets.",
                       'Earlier attempts are nested under their matching prompt. Their failures do not increase the latest-run counts.',
                       'Check fixture and target differences before comparing attempts. Prompt matches do not guarantee identical input context.',
                       f'A returned proposal is not automatically a pass. Content predicates matched for {checked} outputs; {unreviewed} other generated outputs require review.',
                       'Archived prompt replays did not apply proposals. The expanded scenarios exercise real acceptance on isolated drafts; browser/export verification is linked below.',
                   ]}
    expanded_latest = [row for row in latest['results'] if row.get('id', '').startswith('E')]
    if expanded_latest:
        saved = sum(row.get('outcome') == 'generated-and-applied-checked' for row in expanded_latest)
        protected = sum(row.get('outcome', '').startswith('expected-') for row in expanded_latest)
        report_data['notes'].append(f'Additional live scenarios: {len(expanded_latest)} prompts; {saved} generated, applied and checked; {protected} expected policy/clarification/stale protections; {len(expanded_latest) - saved - protected} unresolved. Automated predicates do not certify every aspect of academic quality or document formatting.')
    repository_checks = sorted((ROOT / 'test-results').glob('repository-verification-*/summary.json'))
    if repository_checks:
        repository_check = json.loads(repository_checks[-1].read_text())
        report_data['notes'].append(f"Repository retest: {repository_check['latestFunctionalPasses']}/{repository_check['scenarioCount']} editing scenarios passed after acceptance/reload, but {repository_check['creationTimeouts']}/{repository_check['attempts']} creation attempts reached the 60-second mapping timeout. Creation reliability remains unresolved; earlier failures and captured backend errors are retained.")
        additional = repository_check.get('additionalVerification')
        if additional:
            report_data['notes'].append(f"Remaining repository retest: {additional['total']} scenarios; {additional['generatedAppliedChecked']} edits applied/reloaded, {additional['expectedPolicy']} correct capability rejection, {additional['unresolved']} broad-revision plan failure at that attempt (see later revalidation). All six revision creations succeeded in this run. Earlier creation timeouts remain unresolved.")
        broad = repository_check.get('broadRevalidation')
        if broad:
            report_data['notes'].append('Latest broad repository revision revalidation passed on the same untouched revision and unchanged prompt: six sections and 70 operations, accepted/reloaded with preservation checks. Earlier incomplete-plan failure remains historical; two preceding new revision creations failed with HTTP 502.')
    browser_evidence = ROOT / 'test-results/ai-browser-export-verification/verification.json'
    if browser_evidence.exists():
        verification = json.loads(browser_evidence.read_text())
        report_data['browserVerification'] = {
            'href': 'archive/main/ai-browser-export-verification/report.html',
            'summary': f"Browser/export verification: {verification['browserScenariosPassed']} scenarios and {len(verification['verificationChecks'])} assertions passed. Remaining PDF pagination issue recorded.",
        }
    payload = json.dumps(report_data, ensure_ascii=False).replace('<', '\\u003c')
    template = Path(__file__).with_name('ai-test-report.html').read_text()
    (OUTPUT / 'report.html').write_text(template.replace('/* REPORT_DATA */ null', payload))
    (OUTPUT / 'README.md').write_text('''# Central AI testing evidence

Open report.html. Scenario records show the latest archived and expanded results, with earlier attempts nested inside each matching prompt. The full catalog and archives remain available for replay and evidence.

Replay every distinct historical prompt against current fixtures, concurrently:
    QA_CONCURRENCY=12 node backend/scripts/test-ai-archived-prompts.cjs

The replay preserves separate explicit field targets. It records fixture adaptations and actual outputs. A returned proposal still requires checking against the prompt; generic scope checks are not a complete intent verifier.

Retest selected scenarios with the same saved fixture contents:
    QA_REPLAY_FROM=test-results/ai-archived-prompts-complete/results.json QA_REPLAY_IDS=P011,P087 QA_CONCURRENCY=2 node backend/scripts/test-ai-archived-prompts.cjs

After rebuilding, completed retests replace matching latest scenario records. Their superseded results remain under Earlier attempts.

Rebuild from the repository root:
    python3 scripts/build-ai-test-report.py

List available live rerun suites:
    python3 scripts/build-ai-test-report.py --list

Run supported suites against an already running local backend and QA database:
    python3 scripts/build-ai-test-report.py --rerun all --api http://localhost:5000

Live reruns call the configured model, incur API cost and create QA drafts. They do not apply proposals. Existing harness fixture IDs must still exist. Browser acceptance/rejection and historical deleted fixtures require their own setup; these are not covered by --rerun all. Outputs use new timestamped directories. Rebuild afterward to index them.
''')
    print(json.dumps({'reports': len(reports), 'caseRecords': len(cases), 'archivedFiles': len(evidence), 'output': str(OUTPUT / 'report.html')}))


SUITES = {
    'expanded-50': ('backend/scripts/test-ai-expanded-scenarios.cjs', {}),
    'table-fields': ('backend/scripts/test-ai-table-field-matrix.cjs', {}),
    'operations': ('backend/scripts/test-ai-operation-matrix.cjs', {'QA_VALID_CONTROLS': '1', 'QA_EXTRA_OPERATIONS': '1'}),
    'apa': ('backend/scripts/test-ai-table-field-matrix.cjs', {'QA_APA': '1'}),
}


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--list', action='store_true')
    parser.add_argument('--rerun', choices=['all', *SUITES])
    parser.add_argument('--api', default='http://localhost:5000')
    parser.add_argument('--cases', help='Comma-separated harness case IDs; select one suite.')
    args = parser.parse_args()
    if args.list:
        for name, (script, _) in SUITES.items():
            print(name + ': ' + script)
    elif args.rerun:
        import os
        import subprocess
        if args.cases and args.rerun == 'all':
            parser.error('--cases requires one suite')
        stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%S%fZ')
        from concurrent.futures import ThreadPoolExecutor

        def rerun(name):
            script, flags = SUITES[name]
            env = {**os.environ, **flags, 'QA_API_ROOT': args.api,
                   'QA_OUTPUT': str(ROOT / 'test-results' / ('ai-retest-' + stamp + '-' + name))}
            # Do not inherit a shell filter that silently changes the advertised suite.
            for key in ('QA_CASES', 'QA_APA', 'QA_VALID_CONTROLS', 'QA_EXTRA_OPERATIONS'):
                if key not in flags:
                    env.pop(key, None)
            if args.cases:
                env['QA_CASES'] = args.cases
            print('Running ' + name, flush=True)
            return name, subprocess.run(['node', str(ROOT / script)], cwd=ROOT, env=env).returncode

        names = list(SUITES) if args.rerun == 'all' else [args.rerun]
        with ThreadPoolExecutor(max_workers=len(names)) as pool:
            failures = [name for name, code in pool.map(rerun, names) if code]
        if failures:
            raise SystemExit('Harness process failed: ' + ', '.join(failures))
        print('Inspect recorded case outcomes, then rebuild the central report. Harness exit status alone is not a pass rate.')
    else:
        build()
