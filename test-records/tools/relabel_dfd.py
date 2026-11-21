import re

PATH = '/home/agaseeyyy/Documents/projects/personal/syllabus-system/.files/diagram/DATA_FLOW_DIAGRAMS.drawio'
data = open(PATH, encoding='utf-8').read()

# page name -> {edge id: new data/information label}
mapping = {
    'DFD Level 0 (System Decomposition)': {
        'E_1_1': 'Role Assignments',
        'FIX8': 'Updated Role Details',
        'E_8_1': 'Sync Configuration',
        'E_1_3': 'User Records',
        'E_1_4': 'Stored Credentials',
        'E_1_9': 'Login Audit Record',
        'FIX2': 'Term Settings Data',
        'E_8_3': 'Sync Schedule Data',
        'FIX7': 'Updated Sync Schedule',
        'E_8_5': 'Sync Run Log',
        'E_8_2': 'Book Records',
        'E_8_7': 'Author Records',
        'E_8_8': 'Book Chunks',
        'E_8_4': 'Course Data',
        'E_PC_2': 'Instructor Assignments',
        'E_INST_2': 'Course Details',
        'ADD_U2': 'Eligible Faculty List',
        'E_2_2': 'Course Records',
        'E_2_3': 'Curriculum Data',
        'E_2_4': 'Program Data',
        'E_3_1': 'Template File',
        'E_3_2': 'Template Preview',
        'E_3_3': 'Template Data',
        'E_INST_4_1': 'Edited Syllabus Content',
        'PD_4_1': 'Template Data',
        'PD_4_2': 'Course Data',
        'PD_4_6': 'Retrieved Book Chunks',
        'PD_4_4': 'Syllabus Draft Data',
        'E_INST_5_1': 'Submitted Syllabus Draft',
        'PD_5_1': 'Syllabus Draft List',
        'PD_5_2': 'Updated Review Status',
        'PD_5_3': 'Review Log Data',
        'N1': 'Notification Data',
        'E_6_5': 'Revision Request',
        'PD_6_1': 'Approved Syllabus Data',
        'ADD_T6': 'Template Structure Data',
        'PD_6_2': 'Final Check Log',
        'E_6_1': 'Final Check Decision',
        'E_INST_6': 'Document Download Request',
        'E_PC_7': 'Archive Search Criteria',
        'E_INST_7': 'Archive Search Criteria',
        'PD_7_1': 'Archive Query Parameters',
        'R1': 'Cloned Syllabus Draft',
        'BAL_P4_sel': 'Selected Course',
        'BAL_P4_req': 'Suggestion Request',
        'BAL_P4_imp': 'Imported Syllabus File',
        'BAL_P6_upd': 'Updated Syllabus Status',
    },
    'DFD Level 1 - Process 1.0 (User Management)': {
        'E11_4': 'Stored Credentials',
        'E12_1': 'Role Assignments',
        'E12_3': 'Updated User Records',
        'E13_2': 'Login Audit Record',
        'E_SYS_1': 'Term Settings Data',
    },
    'DFD Level 1 - Process 2.0 (Curriculum and Courses)': {
        'E21_3': 'Curriculum Data',
        'E22_2': 'Course Details',
        'E22_3': 'Course Records',
        'E22_4': 'Curriculum Data',
        'E23_1': 'Instructor Assignment Data',
        'E23_2': 'Self-Assignment Details',
        'E23_3': 'Eligible Faculty List',
        'E23_4': 'Instructor Assignments',
        '2': 'Program Data',
    },
    'DFD Level 1 - Process 3.0 (Template Management)': {
        'E31_1': 'Template File',
        'E31_3': 'Template File',
        'E33_3': 'Template Data',
        'E34_1': 'Template Preview',
        'E34_2': 'Template Preview',
        'E34_3': 'Template Data',
    },
    'DFD Level 1 - Process 4.0 (Syllabus Authoring)': {
        'E41_1': 'Selected Course',
        'E41_2': 'Template Data',
        'E41_3': 'Course Data',
        'E41_4': 'Syllabus Draft Data',
        'E42_1': 'Edited Syllabus Content',
        'E42_3': 'Syllabus Draft Data',
        'E43_1': 'Suggestion Request',
        'E43_5': 'Syllabus Draft Data',
        'E44_1': 'Imported Syllabus File',
        'E44_2': 'Syllabus Draft Data',
        'E43_6': 'Retrieved Book Chunks',
    },
    'DFD Level 1 - Process 5.0 (Review and Revision)': {
        'E51_1': 'Submitted Syllabus Draft',
        'E51_2': 'Updated Review Status',
        'E51_3': 'Submission Log Data',
        'E52_1': 'Syllabus Draft List',
        'E52_4': 'Review Log Data',
        'E53_1': 'Approval / Revision Decision',
        'E53_2': 'Updated Review Status',
        'E53_3': 'Review Log Data',
        'E54_1': 'Resolved Comment Data',
        'E54_2': 'Resolution Log Data',
        'E_NOTIF_5': 'Notification Data',
    },
    'DFD Level 1 - Process 6.0 (Print and Export)': {
        'E61_1': 'Approved Syllabus Data',
        'E62_2': 'Template Structure Data',
        'E63_2': 'Final Document Request',
        'E64_1': 'Final Check Decision',
        'E64_2': 'Updated Check Status',
        'E64_3': 'Final Check Log',
    },
    'DFD Level 1 - Process 7.0 (Repository and Archival)': {
        'E71_1': 'Syllabus Archive Data',
        'E71_2': 'Archived Flag Data',
        'E72_1': 'Archive Search Criteria',
        'E72_2': 'Archive Query Parameters',
        'E73_1': 'Share Link Request',
        'E73_2': 'Public Share Settings',
        'E74_1': 'Draft Clone Request',
        'E74_2': 'Cloned Syllabus Draft',
    },
    'DFD Level 1 - Process 8.0 (Book Management)': {
        'E81_1': 'Sync Configuration',
        'E81_2': 'Sync Schedule Data',
        'E82_1': 'Course Data',
        'E83_1': 'Book Records',
        'E84_1': 'Book Chunks',
        'E85_1': 'Sync Run Log',
        'E83_4': 'Author Records',
    },
    'DFD Level 2 - Process 3.2 (Template AI Analysis)': {
        'E324_3': 'Existing Template Data',
    },
    'DFD Level 2 - Process 4.3 (Syllabus Generation and RAG Verification)': {
        'E431_2': 'Course Title and Code',
        'E431_3': 'Template Section Constraints',
        'E433_4': 'Book Lookup Topic Queries',
        'E435_1': 'Citation Check Feedback',
    },
    'DFD Level 2 - Process 5.2 (Page-Anchored Review)': {
        'E521_1': 'Selected Text and Comment Pin Location',
        'E521_2': 'Rendered Document Pages',
        'E522_1': 'Comment Note Text',
        'E523_1': 'Staged Comments Badge and Overlay Data',
        'E523_2': 'Staged Comments Batch',
        'E524_1': 'Reviewer Identification Data',
        'E524_2': 'Review Log Comment Data',
        'E524_3': 'Submission Confirmation',
    },
}

diagram_pat = re.compile(r'(<diagram\b[^>]*\bname="([^"]+)"[^>]*>)(.*?)(</diagram>)', re.S)
total = 0
warnings = []

def fix_diagram(m):
    global total
    name = m.group(2)
    block = m.group(3)
    mp = mapping.get(name, {})
    for eid, newval in mp.items():
        epat = re.compile(r'(<mxCell id="' + re.escape(eid) + r'"[^>]*?value=")[^"]*(")')
        block, cnt = epat.subn(lambda mm: mm.group(1) + newval + mm.group(2), block)
        total += cnt
        if cnt == 0:
            warnings.append(f'{name}: edge id {eid} NOT FOUND')
    return m.group(1) + block + m.group(4)

new_data = diagram_pat.sub(fix_diagram, data)
open(PATH, 'w', encoding='utf-8').write(new_data)

print(f'Total replacements: {total}')
print('Warnings:', len(warnings))
for w in warnings:
    print('  ' + w)
