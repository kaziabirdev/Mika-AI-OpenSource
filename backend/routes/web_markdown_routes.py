"""REST API routes for Firecrawl-style Web-to-Markdown scraping & crawling."""

from flask import Blueprint, jsonify, request

from services.web_markdown_service import (
    crawl_site_to_markdown,
    scrape_url_to_markdown,
)

web_markdown_bp = Blueprint('web_markdown_bp', __name__)


@web_markdown_bp.route('/api/web/scrape', methods=['POST'])
def api_web_scrape():
    data = request.get_json(silent=True) or {}
    if data.get('internet_enabled') is False:
        return jsonify({
            'error': 'Offline Mode is active. Switch to Online in the header to scrape web pages.'
        }), 403

    url = str(data.get('url') or '').strip()
    if not url:
        return jsonify({'error': 'URL is required.'}), 400

    include_links = data.get('include_links', True)
    try:
        max_chars = int(data.get('max_chars') or 24000)
    except (TypeError, ValueError):
        max_chars = 24000

    try:
        result = scrape_url_to_markdown(
            url,
            max_chars=max(1000, min(60000, max_chars)),
            include_links=bool(include_links),
            internet_enabled=True,
        )
        return jsonify(result), 200
    except PermissionError as err:
        return jsonify({'error': str(err)}), 403
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Failed to scrape URL: {str(err)}'}), 502


@web_markdown_bp.route('/api/web/crawl', methods=['POST'])
def api_web_crawl():
    data = request.get_json(silent=True) or {}
    if data.get('internet_enabled') is False:
        return jsonify({
            'error': 'Offline Mode is active. Switch to Online in the header to crawl websites.'
        }), 403

    url = str(data.get('url') or '').strip()
    if not url:
        return jsonify({'error': 'URL is required.'}), 400

    include_links = data.get('include_links', True)
    try:
        max_pages = int(data.get('max_pages') or 5)
    except (TypeError, ValueError):
        max_pages = 5

    try:
        result = crawl_site_to_markdown(
            url,
            max_pages=max_pages,
            include_links=bool(include_links),
            internet_enabled=True,
        )
        return jsonify(result), 200
    except PermissionError as err:
        return jsonify({'error': str(err)}), 403
    except ValueError as err:
        return jsonify({'error': str(err)}), 400
    except Exception as err:
        return jsonify({'error': f'Failed to crawl site: {str(err)}'}), 502
