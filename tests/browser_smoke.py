"""Run against static build served at http://127.0.0.1:8765; requires Python Playwright + Chromium."""
from playwright.sync_api import sync_playwright
from pathlib import Path
import os
import tempfile

with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
    page = browser.new_page(viewport={'width':1440,'height':900})
    errors = []
    page.on('pageerror',lambda e: errors.append(str(e)))
    page.goto('http://127.0.0.1:8765/')
    page.get_by_role('heading',name="Today's casework").first.wait_for()
    page.get_by_role('button',name='Try example board').click()
    page.get_by_role('heading',name='Operation: Finals').wait_for()
    page.get_by_role('button',name='Zoom in').click()
    assert page.get_by_role('button',name='Reset zoom to 100 percent').inner_text() == '115%'
    page.get_by_role('button',name='Fit board to view').click()
    page.get_by_role('button',name='Link cards').click()
    page.get_by_role('button',name='Link Review electrostatics').click()
    page.get_by_role('button',name='Link Finish circuit tutorial').click()
    page.get_by_text('Visual thread added.',exact=True).wait_for()
    page.get_by_role('button',name='Link Finish circuit tutorial').click()
    page.get_by_role('button',name='Link Review electrostatics').click()
    page.get_by_text('Visual thread removed.',exact=True).wait_for()
    page.get_by_role('button',name='Link cards').click()
    page.get_by_role('button',name='Complete Review electrostatics').click()
    page.get_by_role('button',name='Reopen Review electrostatics').wait_for()
    page.get_by_role('button',name='Back to my slices').click()
    assert page.get_by_role('button',name='View Review electrostatics').count() == 0
    page.keyboard.press('Control+k')
    page.get_by_label('What needs doing?').fill('Finish physics tutorial')
    page.get_by_role('button',name='Add optional details').click()
    page.get_by_label('Minutes').fill('45')
    page.get_by_role('button',name='Create slice',exact=True).click()
    page.get_by_role('button',name='View Finish physics tutorial').wait_for()
    page.get_by_role('button',name='Complete Finish physics tutorial').click()
    page.get_by_role('button',name='Reopen Finish physics tutorial').wait_for()
    page.get_by_role('button',name='Move Finish physics tutorial (drag or arrow keys)').focus()
    pin = page.get_by_role('button',name='Move Finish physics tutorial (drag or arrow keys)')
    x_before = pin.bounding_box()['x']
    page.keyboard.press('ArrowRight')
    assert pin.bounding_box()['x'] > x_before
    x_after = pin.bounding_box()['x']
    page.reload()
    page.get_by_role('button',name='Reopen Finish physics tutorial').wait_for()
    assert abs(pin.bounding_box()['x'] - x_after) < 2
    page.get_by_role('button',name='All Slices').click()
    page.get_by_role('button',name='Reopen Finish physics tutorial').click()
    page.get_by_role('button',name='Investigation Board').click()
    page.get_by_role('button',name='Complete Finish physics tutorial').wait_for()
    page.get_by_role('button',name='Toggle theme').click()
    assert 'dark' in page.locator('.app').get_attribute('class')
    page.get_by_role('button',name='Collapse sidebar').click()
    assert 'closed' in page.locator('aside').first.get_attribute('class')
    page.reload()
    page.get_by_role('button',name='Pin sidebar').wait_for()
    assert 'dark' in page.locator('.app').get_attribute('class')
    page.get_by_role('button',name='Pin sidebar').click()
    page.screenshot(path=str(Path(tempfile.gettempdir())/'loaf-board-dark.png'))
    page.set_viewport_size({'width':800,'height':700})
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    assert not errors, errors
    print('Browser smoke passed: example isolation, board capture/complete/move/reload, list sync, theme, sidebar, narrow viewport.')
    browser.close()
