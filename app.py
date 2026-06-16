from flask import Flask, jsonify, render_template
import urllib.request
import urllib.error
import xml.etree.ElementTree as ET
import re
import os

app = Flask(__name__)

# Constants
FEED_URL = 'https://docs.cloud.google.com/feeds/bigquery-release-notes.xml'

def clean_html_to_text(html_str):
    """Clean HTML tags and decode common entities to create raw text for tweets."""
    # Remove HTML tags
    text = re.sub(r'<[^>]+>', '', html_str)
    # Decode HTML entities
    text = (text.replace('&nbsp;', ' ')
                .replace('&amp;', '&')
                .replace('&lt;', '<')
                .replace('&gt;', '>')
                .replace('&quot;', '"')
                .replace('&#39;', "'"))
    # Normalize whitespaces
    text = re.sub(r'\s+', ' ', text).strip()
    return text

def parse_xml_feed(xml_content):
    """Parse the Atom XML feed content and structure it into lists of updates grouped by date."""
    root = ET.fromstring(xml_content)
    
    # Atom namespace dictionary
    ns = {'atom': 'http://www.w3.org/2005/Atom'}
    
    entries = []
    for entry in root.findall('atom:entry', ns):
        # Extract title (usually the date, e.g., "June 15, 2026")
        title = entry.find('atom:title', ns)
        date_str = title.text.strip() if title is not None else "Unknown Date"
        
        # Extract ID
        id_node = entry.find('atom:id', ns)
        entry_id = id_node.text.strip() if id_node is not None else ""
        
        # Extract update time
        updated_node = entry.find('atom:updated', ns)
        updated_time = updated_node.text.strip() if updated_node is not None else ""
        
        # Extract link
        link_node = entry.find('atom:link', ns)
        link = link_node.attrib.get('href', '') if link_node is not None else ""
        
        # Extract HTML content
        content_node = entry.find('atom:content', ns)
        content_html = content_node.text if content_node is not None else ""
        
        sub_updates = []
        if content_html:
            # Clean up content_html to ensure clean representation
            content_html = content_html.strip()
            
            # The Google Cloud release notes use <h3>Category</h3> headers inside the content.
            # We split the HTML content by <h3>Heading</h3> to isolate specific updates.
            pattern = re.compile(r'<h3>([^<]+)</h3>', re.IGNORECASE)
            parts = pattern.split(content_html)
            
            if len(parts) > 1:
                # Splitting results in: [pre_h3_content, category1, content1, category2, content2, ...]
                for i in range(1, len(parts), 2):
                    category = parts[i].strip()
                    content = parts[i+1].strip() if i+1 < len(parts) else ""
                    
                    sub_updates.append({
                        'id': f"{entry_id}-{i}",
                        'category': category,
                        'content_html': content,
                        'content_text': clean_html_to_text(content)
                    })
            else:
                sub_updates.append({
                    'id': f"{entry_id}-0",
                    'category': 'Update',
                    'content_html': content_html,
                    'content_text': clean_html_to_text(content_html)
                })
        
        entries.append({
            'date': date_str,
            'updated': updated_time,
            'link': link,
            'updates': sub_updates
        })
        
    return entries

@app.route('/')
def index():
    """Render the main application page."""
    return render_template('index.html')

@app.route('/api/release-notes')
def get_release_notes():
    """Fetch and parse release notes from the Google Cloud Atom Feed."""
    try:
        req = urllib.request.Request(
            FEED_URL, 
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Flask/BigQueryReleaseHub'}
        )
        with urllib.request.urlopen(req, timeout=15) as response:
            xml_data = response.read()
            
        notes = parse_xml_feed(xml_data)
        return jsonify({
            'success': True,
            'data': notes
        })
    except urllib.error.URLError as e:
        app.logger.error(f"Failed to fetch release notes: {e}")
        return jsonify({
            'success': False,
            'error': f"Failed to connect to release feed: {str(e.reason)}"
        }), 502
    except ET.ParseError as e:
        app.logger.error(f"Failed to parse XML: {e}")
        return jsonify({
            'success': False,
            'error': f"Failed to parse feed data: {str(e)}"
        }), 500
    except Exception as e:
        app.logger.error(f"Unexpected error: {e}")
        return jsonify({
            'success': False,
            'error': f"An unexpected error occurred: {str(e)}"
        }), 500

if __name__ == '__main__':
    # Running locally on localhost:5000
    app.run(host='127.0.0.1', port=5000, debug=True)
